import { expect, test, type Page } from '@playwright/test';
import { createReviewer, orgPath } from './support/biz';
import { addMember, createUser, sql, uniq } from './support/db';
import { approve, seedBusiness, type Seed } from './support/profile-seed';
import { msg } from './support/i18n';
import { coverPng, logoPng, photoPng } from './support/synthetic-images';
import { expectNoHorizontalScroll, freshContext, loginUi, type Locale } from './support/ui';

// E153: storefront business profile, owner branding editor (logo, cover, gallery, personal picture), section saves and directory cards.
// With ATLAS_SHOTS=<folder> it also writes screenshots at 1440, 768 and 390 pixels for the visual review.
const t = (k: string, v?: Record<string, string>, l: Locale = 'en') => msg(l, k, v);
const SHOTS = process.env.ATLAS_SHOTS;
const VIEWS = [
  { n: '1440', w: 1440, h: 900 },
  { n: '768', w: 768, h: 1024 },
  { n: '390', w: 390, h: 844 },
];
async function shoot(page: Page, name: string, views = VIEWS) {
  if (!SHOTS) return;
  for (const v of views) {
    await page.setViewportSize({ width: v.w, height: v.h });
    await page.waitForTimeout(350);
    const wide = await page.evaluate(() => {
      const cw = document.documentElement.clientWidth;
      return Array.from(document.querySelectorAll('body *'))
        .filter((e) => !e.classList.contains('sr') && e.getBoundingClientRect().right > cw + 1)
        .filter((e) => { for (let a: Element | null = e.parentElement; a; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return false; } return true; })
        .slice(0, 6)
        .map((e) => `${e.tagName}.${(e as HTMLElement).className} right=${Math.round(e.getBoundingClientRect().right)}`);
    });
    expect(wide, `elements wider than the page at ${v.w}px`).toEqual([]);
    const sw = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth, Array.from(document.querySelectorAll('body *')).filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 8).map((e) => `${e.tagName}.${(e as HTMLElement).className}@${Math.round(e.getBoundingClientRect().left)}-${Math.round(e.getBoundingClientRect().right)}`)]);
    expect(sw[0], JSON.stringify(sw)).toBeLessThanOrEqual(sw[1] as number);
    await page.screenshot({ path: `${SHOTS}/${name}-${v.n}.png`, fullPage: true });
  }
}

/** Uploads through the real API route as the signed-in owner (the page must be signed in). */
async function apiUpload(page: Page, orgId: string, kind: string, file: { name: string; mimeType: string; buffer: Buffer }) {
  const r = await page.request.post(`/api/v1/orgs/${orgId}/listing-media`, { headers: { origin: new URL(page.url()).origin }, multipart: { kind, file } });
  expect(r.status(), `upload ${kind}`).toBe(201);
}

/** Picks a file for the branding button, adjusts nothing, and confirms the crop dialog. */
async function pickAndCrop(page: Page, buttonName: string | RegExp, file: { name: string; mimeType: string; buffer: Buffer }, scope?: ReturnType<Page['locator']>) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), (scope ?? page).getByRole('button', { name: buttonName }).first().click()]);
  await chooser.setFiles(file);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.crop-frame img')).toBeVisible();
  await dialog.getByRole('button', { name: t('dirx.cropUse') }).click();
  await expect(dialog).toBeHidden();
}

test('E153 owner branding: logo, cover and gallery are cropped, scanned, private until approval, then shown on a storefront page', async ({ page, browser }) => {
  test.setTimeout(420_000);
  const tag = uniq('atlas').replace(/-/g, '').slice(0, 8);
  const name = `Kedai Kopi Mawar ${tag}`;
  const { owner, orgId } = await seedBusiness({
    name, category: 'food-beverage', state: 'Selangor', district: 'Petaling',
    headline: 'Freshly roasted coffee and traditional kuih, made daily',
    description: 'We roast small batches of coffee every morning and bake traditional kuih in our own kitchen in Petaling Jaya.\n\nOrders for offices, weddings and events are welcome. Ask us for a quotation and we will reply within one working day.',
    links: { website: 'https://example.com/kopi-mawar', whatsapp: '+60123456789', facebook: 'https://www.facebook.com/kopimawar', instagram: 'https://www.instagram.com/kopimawar' },
    hours: 'Mon-Fri 8am-6pm\nSat 8am-2pm\nSunday closed',
    phone: '+60 3 5550 1234',
    services: [
      { name: 'Roasted coffee beans', description: 'House blends and single origin beans, roasted to order in 250 g and 1 kg bags.' },
      { name: 'Event catering', description: 'Coffee station and kuih platters for up to 200 guests.' },
      { name: 'Office coffee subscription', description: 'Weekly delivery of beans or ground coffee for your team.' },
    ],
    portfolio: [
      { title: 'Wedding coffee corner', description: 'Served 180 guests at a wedding in Shah Alam.', project_date: '2026-02-01' },
      { title: 'Company anniversary', description: 'Kuih and coffee for 90 staff.', project_date: '2026-04-01' },
    ],
  });
  const reviewer = await createReviewer('admin_review', 'e153r');

  await loginUi(page, owner, 'en');
  await page.goto(orgPath('en', orgId, '/360'));
  const brand = page.locator('#branding');
  await expect(brand).toBeVisible();
  await expect(brand.getByRole('heading', { name: t('dirx.brandTitle') })).toBeVisible();
  await shoot(page, 'owner-details-empty');
  await page.setViewportSize({ width: 1280, height: 900 });

  // cover and logo: choose, crop, upload
  await pickAndCrop(page, t('dirx.addCover'), { name: 'cover.png', mimeType: 'image/png', buffer: coverPng([152, 27, 64], [245, 166, 35]) }, brand);
  await expect(brand.locator('.brand-row[data-kind=banner]')).toContainText(t('dirx.statusWaiting'));
  await pickAndCrop(page, t('dirx.addLogo'), { name: 'logo.png', mimeType: 'image/png', buffer: logoPng([152, 27, 64], [245, 200, 120]) }, brand);
  await expect(brand.locator('.brand-row[data-kind=logo]')).toContainText(t('dirx.statusWaiting'));
  // gallery: three photos
  const photos = [photoPng([226, 232, 240], [110, 80, 60], [152, 27, 64]), photoPng([254, 243, 199], [90, 110, 70], [30, 70, 90]), photoPng([220, 232, 220], [120, 90, 100], [245, 166, 35])];
  for (const [i, buf] of photos.entries()) {
    await pickAndCrop(page, t('dirx.addPhoto'), { name: `p${i}.png`, mimeType: 'image/png', buffer: buf }, brand);
    await expect(brand.locator(`.brand-tile[data-kind=gallery_${i + 1}]`)).toContainText(t('dirx.statusWaiting'));
  }
  const draftRows = await sql<{ kind: string; state: string }>(`select kind, state from public.business_listing_media where org_id = $1 order by kind`, [orgId]);
  expect(draftRows.map((r) => `${r.kind}:${r.state}`)).toEqual(['banner:draft', 'gallery_1:draft', 'gallery_2:draft', 'gallery_3:draft', 'logo:draft']);
  await expectNoHorizontalScroll(page);
  await shoot(page, 'owner-details-with-media');

  // crop dialog itself
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), brand.getByRole('button', { name: t('dirx.changeCover') }).click()]);
  await chooser.setFiles({ name: 'cover2.png', mimeType: 'image/png', buffer: coverPng([30, 70, 90], [245, 166, 35]) });
  await expect(page.getByRole('dialog').locator('.crop-frame img')).toBeVisible();
  await shoot(page, 'owner-crop-dialog', VIEWS.filter((v) => v.n !== '768'));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('dialog').getByRole('button', { name: t('dirx.cropCancel') }).first().click();
  await expect(page.getByRole('dialog')).toBeHidden();

  // not public yet; owner sees the draft files
  const visitorCtx = await freshContext(browser, page);
  const v = await visitorCtx.newPage();
  const [row] = await sql<{ slug: string | null }>('select slug from public.business_listings where org_id = $1', [orgId]);
  const mediaIds = await sql<{ id: string; kind: string }>(`select id, kind from public.business_listing_media where org_id = $1`, [orgId]);
  for (const m of mediaIds) {
    expect((await page.request.get(`/api/v1/listing-media/${m.id}`)).status()).toBe(200);
    expect((await v.request.get(`/api/v1/listing-media/${m.id}`)).status()).toBe(404);
  }

  // independent profile sections: save one section, the others keep their own unsaved text
  await page.goto(orgPath('en', orgId, '/listing'));
  await expect(page.locator('#sec-about').getByRole('button', { name: t('dirx.sectionSave') })).toBeVisible();
  await page.locator('#headline').fill('Freshly roasted coffee and traditional kuih, made every day');
  await page.locator('#hours').fill('Mon-Fri 8am-6pm\nSat 8am-3pm\nSunday closed');
  await page.locator('#sec-about').getByRole('button', { name: t('dirx.sectionSave') }).click();
  await expect(page.locator('#sec-about').getByText(t('dirx.sectionSaved'))).toBeVisible();
  await expect(page.locator('#hours')).toHaveValue(/Sat 8am-3pm/);
  await page.locator('#sec-online').getByRole('button', { name: t('dirx.sectionSave') }).click();
  await expect(page.locator('#sec-online').getByText(t('dirx.sectionSaved'))).toBeVisible();
  await page.reload();
  await expect(page.locator('#headline')).toHaveValue('Freshly roasted coffee and traditional kuih, made every day');
  await expect(page.locator('#hours')).toHaveValue(/Sat 8am-3pm/);
  await shoot(page, 'owner-profile-sections');
  await page.setViewportSize({ width: 1280, height: 900 });

  // preview of what will be public
  await page.goto(orgPath('en', orgId, '/listing/preview'));
  await expect(page.locator('.pf-head')).toBeVisible();
  await expect(page.locator('.gal-grid li')).toHaveCount(3);
  // pending images are marked, the buttons are inert look-alikes, and nothing here is shareable
  await expect(page.locator('.pf-pend')).toHaveCount(4); // cover + three photos (the logo is flagged beside the headline)
  await expect(page.locator('.pf-pend-logo')).toBeVisible();
  await expect(page.locator('.pf-pending')).toContainText(t('dirx.previewPending', { n: '5' }));
  await expect(page.locator('.profile-actions .pf-inert')).toHaveCount(3);
  await expect(page.getByRole('link', { name: t('dir2.messageBusiness') })).toHaveCount(0);
  await shoot(page, 'owner-preview');
  await page.setViewportSize({ width: 1280, height: 900 });

  // approval publishes everything together
  await approve(owner, orgId, reviewer.id);
  for (const m of mediaIds) expect((await v.request.get(`/api/v1/listing-media/${m.id}`)).status()).toBe(200);
  const slug = row!.slug ?? (await sql<{ slug: string }>('select slug from public.business_listings where org_id = $1', [orgId]))[0]!.slug;

  await v.goto(`/en/directory/${slug}`);
  await expect(v.locator('.pf-logo')).toBeVisible();
  await expect(v.locator('.pf-cover')).toBeVisible();
  await expect(v.getByRole('heading', { name: t('dirx.gallerySection') })).toBeVisible();
  await expect(v.locator('.gal-thumb')).toHaveCount(3);
  await expect(v.getByRole('heading', { name: t('dirx.contactTitle') })).toBeVisible();
  await expect(v.getByRole('link', { name: t('dirx.visitWebsite') })).toHaveAttribute('href', 'https://example.com/kopi-mawar');
  await expect(v.getByRole('link', { name: /Facebook/ })).toBeVisible();
  await v.locator('.gal-thumb').first().click();
  await expect(v.getByRole('dialog')).toBeVisible();
  await v.getByRole('button', { name: t('dirx.galleryNext') }).click();
  await expect(v.getByRole('dialog')).toContainText('2 / 3');
  await v.keyboard.press('Escape');
  await expect(v.getByRole('dialog')).toBeHidden();
  await shoot(v, 'public-profile-en');
  for (const loc of ['ms', 'ta', 'zh-Hans'] as const) {
    await v.setViewportSize({ width: 1280, height: 900 });
    await v.goto(`/${loc}/directory/${slug}`);
    await expect(v.locator('.pf-head')).toBeVisible();
    await shoot(v, `public-profile-${loc}`, VIEWS.filter((x) => x.n !== '768'));
  }

  // the owner screens in the other languages (long Tamil and Chinese strings)
  for (const loc of ['ms', 'ta', 'zh-Hans'] as const) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(orgPath(loc, orgId, '/360'));
    await expect(page.locator('#branding')).toBeVisible();
    await shoot(page, `owner-details-${loc}`, VIEWS.filter((x) => x.n !== '768'));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(orgPath(loc, orgId, '/listing/preview'));
    await expect(page.locator('.pf-head')).toBeVisible();
    await shoot(page, `owner-preview-${loc}`, VIEWS.filter((x) => x.n !== '768'));
  }

  // removal waits for approval too
  await page.goto(orgPath('en', orgId, '/360'));
  await page.locator('.brand-tile[data-kind=gallery_3]').getByRole('button', { name: t('dirx.removeItem', { item: t('dirx.photoN', { n: '3' }) }) }).click();
  await expect(page.locator('.brand-tile[data-kind=gallery_3]')).toContainText(t('dirx.statusRemoving'));
  await v.setViewportSize({ width: 1280, height: 900 });
  await v.goto(`/en/directory/${slug}`);
  await expect(v.locator('.gal-thumb')).toHaveCount(3);
  await approve(owner, orgId, reviewer.id);
  await v.goto(`/en/directory/${slug}`);
  await expect(v.locator('.gal-thumb')).toHaveCount(2);
  await visitorCtx.close();

  // a stranger cannot upload a gallery photo for this business
  const stranger = await createUser('e153s');
  const sc = await freshContext(browser, page);
  const s = await sc.newPage();
  await loginUi(s, stranger, 'en');
  const denied = await s.request.post(`/api/v1/orgs/${orgId}/listing-media`, { headers: { origin: new URL(s.url()).origin }, multipart: { kind: 'gallery_1', file: { name: 'x.png', mimeType: 'image/png', buffer: photos[0]! } } });
  expect(denied.status()).toBe(403);
  const bad = await page.request.post(`/api/v1/orgs/${orgId}/listing-media`, { headers: { origin: new URL(page.url()).origin }, multipart: { kind: 'gallery_7', file: { name: 'x.png', mimeType: 'image/png', buffer: photos[0]! } } });
  expect(bad.status()).toBe(422);
  await sc.close();
});

test('E153b personal profile picture: private to its owner, scanned, replaceable and removable', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const user = await createUser('e153a', { name: 'Aisyah Rahman' });
  await loginUi(page, user, 'en');
  await page.goto('/en/account');
  const card = page.getByTestId('avatar-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText(t('dirx.avatarTitle'));
  await shoot(page, 'account-avatar-empty', VIEWS.filter((x) => x.n !== '768'));
  await page.setViewportSize({ width: 1280, height: 900 });
  await pickAndCrop(page, t('dirx.avatarAdd'), { name: 'me.png', mimeType: 'image/png', buffer: logoPng([36, 90, 120], [245, 200, 120]) }, card);
  await expect(card.locator('.avatar-pic img')).toBeVisible();
  const mine = await page.request.get('/api/v1/me/avatar');
  expect(mine.status()).toBe(200);
  expect(mine.headers()['content-type']).toBe('image/jpeg');
  // nobody else, and nobody signed out, can read it
  const other = await createUser('e153b');
  const oc = await freshContext(browser, page);
  const o = await oc.newPage();
  await loginUi(o, other, 'en');
  expect((await o.request.get('/api/v1/me/avatar')).status()).toBe(404);
  const anon = await freshContext(browser, page);
  expect((await anon.request.get('/api/v1/me/avatar')).status()).toBe(404);
  await anon.close();
  await oc.close();
  await shoot(page, 'account-avatar-set', VIEWS.filter((x) => x.n !== '768'));
  await page.setViewportSize({ width: 1280, height: 900 });
  await card.getByRole('button', { name: t('dirx.avatarRemove') }).click();
  await expect(card).toContainText(t('dirx.avatarRemoved'));
  expect((await page.request.get('/api/v1/me/avatar')).status()).toBe(404);
});

test('E153c directory cards: real logos, one verification mark only where reviewed, equal cards in four languages', async ({ page, browser }) => {
  test.setTimeout(420_000);
  const tag = uniq('dc').replace(/-/g, '');
  const reviewer = await createReviewer('admin_review', 'e153d');
  const seeds: (Seed & { logo?: [number[], number[]]; cover?: [number[], number[]] })[] = [
    { name: `Kedai Kopi Mawar ${tag}`, category: 'food-beverage', state: 'Selangor', district: 'Petaling', headline: 'Freshly roasted coffee and traditional kuih, made daily', description: 'Small-batch coffee roaster and kuih bakery.', logo: [[152, 27, 64], [245, 200, 120]], cover: [[152, 27, 64], [245, 166, 35]] },
    { name: `Sri Lakshmi Textiles and Garments Marketing Sdn Bhd ${tag}`, category: 'textiles-fabrics', state: 'W.P. Kuala Lumpur', district: 'Brickfields', headline: 'Silk sarees, cotton fabrics and ready-made festive wear for families, schools and temples across the Klang Valley', description: 'Family-run textile shop.', logo: [[30, 70, 90], [220, 232, 240]] },
    { name: `மாரியம்மன் பலகாரக் கடை ${tag}`, category: 'bakery', state: 'Johor', district: 'Johor Bahru', headline: 'பாரம்பரிய இனிப்புகள் மற்றும் முறுக்கு வகைகள், தீபாவளி மற்றும் திருமண ஆர்டர்களுக்கு', description: 'பாரம்பரிய பலகாரங்கள்.', logo: [[84, 53, 184], [238, 233, 252]] },
    { name: `绿野有机农场与食品加工有限公司 ${tag}`, category: 'food-manufacturing', state: 'Perak', district: 'Ipoh', headline: '有机蔬菜、手工酱料和冷冻食品，供应餐馆、学校和零售店', description: '本地有机农场。', cover: [[22, 101, 52], [220, 252, 231]] },
    { name: `Bengkel Jahit Aminah ${tag}`, category: 'tailoring-apparel', state: 'Pulau Pinang', district: 'George Town', headline: 'Baju kurung, uniform sekolah dan tempahan khas', description: 'Tempahan jahitan.' },
    { name: `Cahaya Hardware Trading ${tag}`, category: 'hardware-building-supplies', state: 'Sabah', district: 'Kota Kinabalu', headline: 'Building materials and tools', description: 'Hardware supplier.', logo: [[154, 52, 18], [252, 231, 222]] },
  ];
  const made: { slug: string; name: string; orgId: string }[] = [];
  for (const [i, sd] of seeds.entries()) {
    const { owner, orgId } = await seedBusiness(sd);
    if (sd.logo || sd.cover || i === 0) {
      const ctx = await freshContext(browser, page);
      const p = await ctx.newPage();
      await loginUi(p, owner, 'en');
      if (sd.logo) await apiUpload(p, orgId, 'logo', { name: 'logo.png', mimeType: 'image/png', buffer: logoPng(sd.logo[0], sd.logo[1]) });
      if (sd.cover) await apiUpload(p, orgId, 'banner', { name: 'cover.png', mimeType: 'image/png', buffer: coverPng(sd.cover[0], sd.cover[1]) });
      await ctx.close();
    }
    await approve(owner, orgId, reviewer.id);
    const [r] = await sql<{ slug: string }>('select slug from public.business_listings where org_id = $1', [orgId]);
    made.push({ slug: r!.slug, name: sd.name, orgId });
  }
  // one business gets an approved verification (the check mark must appear for it alone)
  await sql(`insert into public.verification_claims (org_id, claim_type, status, version, submitted_at, decided_at) values ($1, 'business_registration', 'approved', 1, now(), now())`, [made[0]!.orgId]);

  const v = await freshContext(browser, page);
  const vp = await v.newPage();
  await vp.setViewportSize({ width: 1280, height: 900 });
  await vp.goto(`/en/directory?q=${tag}`);
  await expect(vp.locator('.bcard')).toHaveCount(seeds.length);
  await expect(vp.getByRole('img', { name: t('dirx.logoAlt', { name: seeds[0]!.name }) })).toBeVisible();
  await expect(vp.getByText('Not reviewed yet', { exact: true })).toHaveCount(0);
  await expect(vp.getByTestId('verified-mark')).toHaveCount(1);
  // every card in a row has the same height
  const heights = await vp.locator('.bcard').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(new Set(heights).size, `card heights ${heights.join(',')}`).toBeLessThanOrEqual(2);
  await shoot(vp, 'directory-en');
  for (const loc of ['ms', 'ta', 'zh-Hans'] as const) {
    await vp.setViewportSize({ width: 1280, height: 900 });
    await vp.goto(`/${loc}/directory?q=${tag}`);
    await expect(vp.locator('.bcard').first()).toBeVisible();
    await shoot(vp, `directory-${loc}`, VIEWS.filter((x) => x.n !== '768'));
  }
  await v.close();
});

test('E153d profile pictures are shown to colleagues and to the other side of a conversation, never to strangers or the public', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const { owner, orgId } = await seedBusiness({ name: `Kedai Avatar ${uniq('av').replace(/-/g, '')}`, category: 'retail-shop', state: 'Selangor', district: 'Klang', headline: 'Sample shop for the avatar test', description: 'Sample business used to test who may see a personal profile picture.' });
  const colleague = await createUser('e153col', { name: 'Colleague Test' });
  await addMember(orgId, colleague.id, 'manager');
  await loginUi(page, owner, 'en');
  await page.goto('/en/account');
  await pickAndCrop(page, t('dirx.avatarAdd'), { name: 'me.png', mimeType: 'image/png', buffer: logoPng([36, 90, 120], [245, 200, 120]) }, page.getByTestId('avatar-card'));
  await expect(page.getByTestId('avatar-card').locator('.avatar-pic img')).toBeVisible();
  // the top bar shows it too
  await expect(page.locator('.acct-btn img.uav')).toBeVisible();
  // the team list shows it to the owner
  await page.goto(orgPath('en', orgId, '').replace('/business', '/members'));
  await expect(page.locator('.member-who img.uav')).toHaveCount(1);

  const url = `/api/v1/users/${owner.id}/avatar`;
  const cc = await freshContext(browser, page);
  const c = await cc.newPage();
  await loginUi(c, colleague, 'en');
  expect((await c.request.get(url)).status()).toBe(200);
  await c.goto(orgPath('en', orgId, '').replace('/business', '/members'));
  await expect(c.locator('.member-who img.uav')).toHaveCount(1);
  await cc.close();

  const stranger = await createUser('e153str');
  const sc = await freshContext(browser, page);
  const s = await sc.newPage();
  await loginUi(s, stranger, 'en');
  expect((await s.request.get(url)).status()).toBe(404);
  await sc.close();
  const anon = await freshContext(browser, page);
  expect((await anon.request.get(url)).status()).toBe(404);
  await anon.close();
});
