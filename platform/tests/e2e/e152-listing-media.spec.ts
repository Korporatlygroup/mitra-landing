import { expect, test, type Page } from '@playwright/test';
import { createReviewer, orgPath, pngWithMetadata } from './support/biz';
import { createOrgAs, createUser, sql, uniq } from './support/db';
import { msg } from './support/i18n';
import { expectNoHorizontalScroll, freshContext, loginUi } from './support/ui';

// E152: logo upload through the API route (the crop dialog and the editor screens are covered by E153). An upload is private until the
// listing is approved; removal also waits for approval; a file's metadata is stripped.
const t = (k: string, v?: Record<string, string>) => msg('en', k, v);
const as = (userId: string, statements: string, aal = 'aal1') =>
  sql(`do $do$ begin perform set_config('request.jwt.claims', json_build_object('sub','${userId}','role','authenticated','aal','${aal}')::text, true); set local role authenticated; ${statements} end $do$`);

const row = (page: Page, kind: string) => page.locator(`.brand-row[data-kind=${kind}]`);

test('E152 owner uploads a logo; visitors see it only after approval; a stranger cannot upload', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const tag = uniq('media').replace(/-/g, '');
  const owner = await createUser('e150');
  const name = `Kedai ${tag}`;
  const orgId = await createOrgAs(owner, 'business', name);
  const profile = { business_name: name, category_slugs: ['retail-shop'], state: 'Selangor', district: 'Klang', country: 'MY', registration_status: 'registered', ssm_number: '202600000001', business_type: 'sdn_bhd', contact_phone: '+60 3 0000 0000', contact_email: 'sample@example.test', description: 'Sample business for local testing.' };
  const draft = { headline: 'Sample shop', description: 'Sample business for local testing: made in small batches.', services: [{ name: 'Sample goods', category_slug: 'retail-shop', nationwide: true, areas: [] }], portfolio: [], show_phone: false };
  await as(owner.id, `perform public.save_business_profile('${orgId}', $j$${JSON.stringify(profile)}$j$::jsonb); perform public.save_listing_draft('${orgId}', $j$${JSON.stringify(draft)}$j$::jsonb, 0);`);
  const reviewer = await createReviewer('admin_review', 'e150r');
  const approve = async () => {
    const [l] = await sql<{ draft_version: number }>('select draft_version from public.business_listings where org_id = $1', [orgId]);
    await as(owner.id, `perform public.submit_listing('${orgId}', ${l!.draft_version});`);
    await as(reviewer.id, `perform public.review_listing('${orgId}', 'approve', null, ${l!.draft_version});`, 'aal2');
  };

  await loginUi(page, owner, 'en');
  await page.goto(orgPath('en', orgId, '/360'));
  const logo = row(page, 'logo');
  const up = await page.request.post(`/api/v1/orgs/${orgId}/listing-media`, { headers: { origin: new URL(page.url()).origin }, multipart: { kind: 'logo', file: pngWithMetadata({ name: 'logo.png' }) } });
  expect(up.status()).toBe(201);
  await page.reload();
  await expect(logo).toContainText(t('dirx.statusWaiting'));
  await expectNoHorizontalScroll(page);
  const [draftRow] = await sql<{ id: string }>(`select id from public.business_listing_media where org_id = $1 and state = 'draft'`, [orgId]);
  const url = `/api/v1/listing-media/${draftRow!.id}`;
  expect((await page.request.get(url)).status()).toBe(200);

  const visitor = await freshContext(browser, page);
  const v = await visitor.newPage();
  expect((await v.request.get(url)).status()).toBe(404);

  // another signed-in person may not upload to this business
  const stranger = await createUser('e150s');
  const sc = await freshContext(browser, page);
  const s = await sc.newPage();
  await loginUi(s, stranger, 'en');
  const denied = await s.request.post(`/api/v1/orgs/${orgId}/listing-media`, {
    headers: { origin: new URL(s.url()).origin },
    multipart: { kind: 'logo', file: pngWithMetadata({ name: 'x.png' }) },
  });
  expect(denied.status()).toBe(403);
  await sc.close();

  await approve();
  expect((await v.request.get(url)).status()).toBe(200);
  const [listing] = await sql<{ slug: string }>('select slug from public.business_listings where org_id = $1', [orgId]);
  await v.goto(`/en/directory/${listing!.slug}`);
  await expect(v.getByRole('img', { name: t('dirx.logoAlt', { name }) })).toBeVisible();
  await v.goto(`/en/directory?q=${tag}`);
  await expect(v.getByRole('img', { name: t('dirx.logoAlt', { name }) })).toBeVisible();
  await expect(v.getByRole('link', { name: `${t('dirx.message')}: ${name}` })).toHaveAttribute('href', `/en/directory/${listing!.slug}/message`);
  await expectNoHorizontalScroll(v);

  // removal: still public until approved again
  await page.reload();
  await logo.getByRole('button', { name: t('dirx.removeItem', { item: t('dirx.logo') }) }).click();
  await expect(logo).toContainText(t('dirx.statusRemoving'));
  expect((await v.request.get(url)).status()).toBe(200);
  await approve();
  expect((await v.request.get(url)).status()).toBe(404);
  await visitor.close();
  await sql(`update public.business_listings set live_status = 'unpublished' where org_id = $1`, [orgId]);
});
