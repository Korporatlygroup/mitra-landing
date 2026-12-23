import { expect, test, type Page } from '@playwright/test';
import { createReviewer } from './support/biz';
import { createOrgAs, createUser, sql, uniq } from './support/db';
import { msg } from './support/i18n';
import { approve, as, seedBusiness } from './support/profile-seed';
import { photoPng } from './support/synthetic-images';
import { expectNoHorizontalScroll, loginUi, type Locale } from './support/ui';

// E156: marketplace of products and services. A seller builds a listing with several photos (cover, order, specifications), sends it for
// review; a reviewer approves it; a buyer browses, filters, opens the listing, saves it, asks for a quotation (prefilled) and writes to the
// supplier (prefilled). Photos of a draft stay private. With ATLAS_SHOTS=<folder> it also writes screenshots for the visual review.
const t = (k: string, v?: Record<string, string>, l: Locale = 'en') => msg(l, k, v);
const SHOTS = process.env.ATLAS_SHOTS;
const png = (i: number) => ({ name: `photo-${i}.png`, mimeType: 'image/png', buffer: photoPng([[226, 232, 240], [254, 243, 199], [220, 232, 220]][i % 3]!, [[110, 80, 60], [90, 110, 70], [120, 90, 100]][i % 3]!, [[152, 27, 64], [30, 70, 90], [245, 166, 35]][i % 3]!) });

async function snap(page: Page, name: string) {
  if (!SHOTS) return;
  for (const [n, w, h] of [['1440', 1440, 900], ['390', 390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 80));
      }
      window.scrollTo(0, 0);
    });
    await page.screenshot({ path: `${SHOTS}/${name}-${n}.png`, fullPage: true });
  }
}

async function business(tag: string) {
  const name = `Kedai Rotan ${tag}`;
  const { owner, orgId } = await seedBusiness({
    name, category: 'manufacturing', state: 'Selangor', district: 'Petaling',
    headline: 'Rattan chairs and tables for homes and cafes', description: 'We make rattan furniture in our own workshop in Petaling Jaya.',
    links: {}, hours: '', phone: '', services: [{ name: 'Custom furniture', description: 'Made to your size.' }], portfolio: [],
  });
  const reviewer = await createReviewer('admin_review', 'e155r');
  await approve(owner, orgId, reviewer.id);
  const [l] = await sql<{ slug: string }>('select slug from public.business_listings where org_id = $1', [orgId]);
  return { owner, orgId, name, reviewer, slug: l!.slug };
}

test('E156 seller: guided form, several photos, cover and order, draft, preview, publish; drafts stay private, and INOK can take an item down', async ({ page, browser }) => {
  test.setTimeout(420_000);
  const tag = uniq('mk').replace(/-/g, '').slice(0, 8);
  const { owner, orgId, reviewer } = await business(tag);
  await loginUi(page, owner, 'en');
  await page.goto(`/en/orgs/${orgId}/business/products?new=1`);
  const drawer = page.getByRole('dialog', { name: t('biz2.products.drawerAdd') });
  await expect(drawer).toBeVisible();
  await page.waitForLoadState('networkidle');

  // information
  await drawer.locator('#pf-name').fill(`Rattan cafe chair ${tag}`);
  await drawer.locator('#pf-desc').fill('Natural rattan on a steel frame, made to order in our workshop.');
  await drawer.locator('#pf-group').selectOption({ index: 1 });
  await drawer.locator('#pf-cat').selectOption({ index: 1 });
  // a product shows the order quantity and delivery fields, a service does not
  await expect(drawer.locator('#pf-min')).toBeVisible();
  await expect(drawer.locator('#pf-delivery')).toBeVisible();
  await drawer.locator('#pf-kind').selectOption('service');
  await expect(drawer.locator('#pf-min')).toHaveCount(0);
  await expect(drawer.locator('#pf-delivery')).toHaveCount(0);
  await drawer.locator('#pf-kind').selectOption('product');
  await expect(drawer.locator('#pf-min')).toBeVisible();

  // photos: three at once, then make the third the cover and move it to the front
  await drawer.locator('#pf-photos').setInputFiles([png(0), png(1), png(2)]);
  const tiles = drawer.locator('.mk-tile');
  await expect(tiles).toHaveCount(3);
  await expect(tiles.nth(0)).toHaveClass(/is-cover/);
  await drawer.getByRole('button', { name: t('mkt.photos.makeCover', { n: '3' }) }).click();
  await expect(tiles.nth(2)).toHaveClass(/is-cover/);
  await drawer.getByRole('button', { name: t('mkt.photos.moveEarlier', { n: '3' }) }).click();
  await drawer.getByRole('button', { name: t('mkt.photos.moveEarlier', { n: '2' }) }).click();
  await expect(tiles.nth(0)).toHaveClass(/is-cover/); // the cover moved with its photo (3 -> 2 -> 1)
  await snap(page, 'seller-form-photos');

  // commercial details
  await drawer.locator('#pf-price').fill('320.00');
  await drawer.locator('#pf-unit').selectOption('piece');
  await drawer.locator('#pf-min').fill('4');
  await drawer.locator('#pf-avail').selectOption('made_to_order');
  await drawer.locator('#pf-lead').fill('21');
  await drawer.locator('#pf-delivery').fill('Delivered in Peninsular Malaysia');
  await drawer.getByRole('button', { name: t('mkt.form.specAdd') }).click();
  await drawer.locator('input[name=specLabel]').first().fill('Material');
  await drawer.locator('input[name=specValue]').first().fill('Natural rattan, steel frame');

  // save as draft: the drawer closes, the item is a draft with three photos and a cover
  await drawer.getByRole('button', { name: t('biz2.products.saveDraft') }).click();
  await expect(drawer).toHaveCount(0, { timeout: 60_000 });
  const [prod] = await sql<{ id: string; status: string; availability: string; lead_time_days: number }>(`select id, status, availability, lead_time_days from public.biz_products where org_id = $1`, [orgId]);
  expect(prod!.status).toBe('draft');
  expect(prod!.availability).toBe('made_to_order');
  const media = await sql<{ id: string; sort: number; is_cover: boolean }>(`select id, sort, is_cover from public.biz_product_media where product_id = $1 order by sort`, [prod!.id]);
  expect(media).toHaveLength(3);
  expect(media.filter((m) => m.is_cover)).toHaveLength(1);
  expect(media[0]!.is_cover).toBe(true);

  // a draft photo is private: the owner can see it, a stranger cannot
  const stranger = await browser.newContext();
  const sp = await stranger.newPage();
  expect((await page.request.get(`/api/v1/market-media/${media[0]!.id}`)).status()).toBe(200);
  expect((await sp.request.get(`/api/v1/market-media/${media[0]!.id}`)).status()).toBe(404);
  const anon = await sp.request.get(`/en/marketplace/${prod!.id}`);
  expect(anon.status()).toBe(404);

  // owner preview (the buyer's page with inert buttons)
  await page.goto(`/en/orgs/${orgId}/business/products/${prod!.id}/preview`);
  await expect(page.getByRole('heading', { level: 1, name: `Rattan cafe chair ${tag}` })).toBeVisible();
  await expect(page.getByText(t('mkt.preview.banner')).first()).toBeVisible();
  await snap(page, 'seller-preview');

  // reopen and publish: no review step
  await page.goto(`/en/orgs/${orgId}/business/products`);
  await page.locator('button.prod').first().click();
  const edit = page.getByRole('dialog', { name: t('biz2.products.drawerEdit') });
  await expect(edit).toBeVisible();
  await expect(edit.locator('.mk-tile')).toHaveCount(3);
  await edit.getByRole('button', { name: t('biz2.products.submit') }).click();
  await expect(edit).toHaveCount(0, { timeout: 60_000 });
  const [after] = await sql<{ status: string }>('select status from public.biz_products where id = $1', [prod!.id]);
  expect(after!.status).toBe('live');
  expect((await sp.request.get(`/en/marketplace/${prod!.id}`)).status()).toBe(200);
  expect((await sp.request.get(`/api/v1/market-media/${media[0]!.id}`)).status()).toBe(200);

  // INOK takes it down: hidden at once, and publishing it again now waits for their approval
  const version = async () => (await sql<{ version: number }>('select version from public.biz_products where id = $1', [prod!.id]))[0]!.version;
  await as(reviewer.id, `perform public.admin_biz_product_decide('${prod!.id}', 'reject', 'Photo does not show the item', ${await version()});`, 'aal2');
  expect((await sp.request.get(`/en/marketplace/${prod!.id}`)).status()).toBe(404);
  await page.goto(`/en/orgs/${orgId}/business/products`);
  await page.locator('button.prod').first().click();
  await edit.getByRole('button', { name: t('biz2.products.submit') }).click();
  await expect(edit).toHaveCount(0, { timeout: 60_000 });
  expect((await sql<{ status: string }>('select status from public.biz_products where id = $1', [prod!.id]))[0]!.status).toBe('in_review');
  expect((await sp.request.get(`/en/marketplace/${prod!.id}`)).status()).toBe(404);
  await as(reviewer.id, `perform public.admin_biz_product_decide('${prod!.id}', 'approve', null, ${await version()});`, 'aal2');
  expect((await sp.request.get(`/en/marketplace/${prod!.id}`)).status()).toBe(200);
  await stranger.close();
});

test('E156 buyer: browse, filter, open a listing, zoom, save, request a quotation and message the supplier (both prefilled)', async ({ page }) => {
  test.setTimeout(420_000);
  const tag = uniq('mkb').replace(/-/g, '').slice(0, 8);
  const { orgId, name, slug, owner } = await business(tag);
  const chair = `Rattan cafe chair ${tag}`;
  const quote = `Dining table ${tag}`;
  const [cat] = await sql<{ id: string }>(`select id from public.business_categories where slug = 'manufacturing' limit 1`);
  const ins = async (n: string, price: number | null, extra: Record<string, unknown> = {}) => {
    const [r] = await sql<{ id: string }>(
      `insert into public.biz_products (org_id, kind, name, description, price_cents, unit, min_order, ask_for_quote, status, category_id, availability, lead_time_days, specs, price_from, created_by)
       values ($1, 'product', $2, $3, $4, 'piece', 2, $5, 'live', $6, $7, 14, $8::jsonb, $9, $10) returning id`,
      [orgId, n, `Made in our workshop. ${n}.`, price, price === null, cat?.id ?? null, extra.availability ?? 'available', JSON.stringify([{ label: 'Material', value: 'Rattan' }]), Boolean(extra.from), owner.id],
    );
    return r!.id;
  };
  const chairId = await ins(chair, 32000);
  const tableId = await ins(quote, null, { availability: 'made_to_order' });
  const fromId = await ins(`Stool ${tag}`, 9000, { from: true });
  // two photos for the chair, uploaded the way the app does it (after scanning), so the gallery has something to zoom
  const seller = await loginSeller(page, owner);
  for (const i of [0, 1]) {
    const r = await seller.request.post(`/api/v1/orgs/${orgId}/product-media`, { headers: { origin: new URL(seller.url()).origin }, multipart: { productId: chairId, file: png(i) } });
    expect(r.status()).toBe(201);
  }
  await sql(`update public.biz_products set status = 'live' where id = $1`, [chairId]); // an edit sent it back to draft; the reviewer approved
  const buyer = await createUser('e155b');
  await createOrgAs(buyer, 'buyer', `Synthetic ${uniq('buy')}`);

  // anonymous browsing and filters
  await page.context().clearCookies();
  await page.goto('/en/marketplace');
  await expect(page.getByRole('heading', { level: 1, name: t('mkt.title') })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.locator('#mk-q').fill(tag);
  await page.getByRole('button', { name: t('dir.search') }).click();
  await expect(page).toHaveURL(/q=/);
  const cards = page.locator('.mk-card');
  await expect(cards).toHaveCount(3);
  await expect(page.locator('.mk-card', { hasText: quote }).locator('.mk-card-price')).toHaveText(t('mkt.price.quote'));
  await expect(page.locator('.mk-card', { hasText: `Stool ${tag}` }).locator('.mk-card-price')).toContainText('RM 90.00');
  await expect(page.locator('.mk-card', { hasText: `Stool ${tag}` }).locator('.mk-card-price')).toContainText(t('mkt.price.from', { amount: 'RM 90.00' }).replace(' / piece', '').slice(0, 4));
  await snap(page, 'buyer-browse');
  // on a phone the filters open as a sheet from the Filters button
  const openFilters = async () => {
    const toggle = page.locator('.fp-toggle');
    if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  };
  await openFilters();
  await page.locator('#mk-price').selectOption('quote');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText(quote);
  await openFilters();
  await page.locator('#mk-price').selectOption('');
  await openFilters();
  await page.locator('#mk-avail').selectOption('made_to_order');
  await expect(cards).toHaveCount(1);
  await page.goto(`/en/marketplace?q=${tag}-nothing-here`);
  await expect(page.locator('.empty')).toBeVisible();
  await expectNoHorizontalScroll(page);

  // the listing page: gallery zoom, price state, supplier link
  await page.goto(`/en/marketplace/${chairId}`);
  await expect(page.getByRole('heading', { level: 1, name: chair })).toBeVisible();
  await expect(page.getByText('RM 320.00').first()).toBeVisible();
  await page.locator('.mk-gal-open').click();
  const viewer = page.getByRole('dialog');
  await expect(viewer.locator('.mk-lb-stage img')).toBeVisible();
  await viewer.locator('.mk-lb-stage img').click();
  await expect(viewer.locator('.mk-lb-stage')).toHaveClass(/zoomed/);
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(page.getByRole('link', { name: t('mkt.detail.viewProfile') })).toHaveAttribute('href', new RegExp(`/directory/${slug}$`));
  await snap(page, 'buyer-detail');
  await expect(page.getByText(name).first()).toBeVisible();

  // not signed in: asking for a quotation goes to sign-in and comes back to this listing with the dialog open
  await expect(page.getByRole('link', { name: t('mkt.detail.quote'), exact: true })).toHaveAttribute('href', new RegExp(`/login\\?next=${encodeURIComponent(`/en/marketplace/${chairId}?ask=1`)}$`));

  // signed-in buyer: save, find it under Saved, send the prefilled quotation request
  await loginUi(page, buyer, 'en', `/marketplace/${chairId}`);
  await page.goto(`/en/marketplace/${chairId}`); // sign-in lands in the account's own language (Malay by default)
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: t('mkt.save.save', { name: chair }) }).first().click();
  await expect(page.getByRole('button', { name: t('mkt.save.remove', { name: chair }) }).first()).toBeVisible();
  await page.goto('/en/marketplace/saved');
  await expect(page.locator('.mk-card', { hasText: chair })).toBeVisible();
  await page.goto(`/en/marketplace/${chairId}`);
  await page.getByRole('button', { name: t('mkt.detail.quote') }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('#enq-topic')).toHaveValue(chair);
  await expect(dlg.locator('#enq-details')).toHaveValue(new RegExp(chair));
  await dlg.locator('#enq-details').fill(`Hello, I would like a quotation for "${chair}". Please quote for 10 pieces.`);
  await dlg.locator('form button[type=submit]').click();
  await expect.poll(async () => (await sql(`select 1 from public.enquiries where seller_org_id = $1 and topic = $2`, [orgId, chair])).length, { timeout: 30_000 }).toBeGreaterThan(0);

  // Message supplier goes straight to the conversation with this business (the open one about this listing), with no form first
  await page.goto(`/en/marketplace/${chairId}`);
  await expect(page.getByRole('link', { name: t('mkt.detail.message') })).toHaveAttribute('href', new RegExp(`/directory/${slug}/message\\?product=${chairId}$`));
  await page.getByRole('link', { name: t('mkt.detail.message') }).click();
  await expect(page).toHaveURL(/\/enquiries\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: chair }).first()).toBeVisible();
});

async function loginSeller(page: Page, owner: { email: string; password: string }) {
  await loginUi(page, owner, 'en');
  return page;
}
