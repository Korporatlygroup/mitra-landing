import { expect, test } from '@playwright/test';
import { createUser, sql, strongPassword, uniq, uniqEmail } from './support/db';
import { confirmEmailUi, expectNoHorizontalScroll, loginUi } from './support/ui';
import { msg } from './support/i18n';
import { axeClean } from './support/p5-buyer';

// Signed-out preview of a reviewed opportunity, the server-side gate, and the return to the exact page after signing in.
const release = uniq('r-pub-release');
const id = uniq('r-pub-tender');
const path = `/en/business-help/opportunities/tender/${id}`;
const SECRET = `members-only-requirement-${id}`;
const SOURCE = `https://example.test/members-only/${id}`;

test.beforeAll(async () => {
  const payload = { title: `Synthetic public tender ${id}`, issuer: 'Synthetic Authority', summary: 'A synthetic tender summary for the public preview.',
    requirements: SECRET, closes_at: new Date(Date.now() + 9 * 86_400_000).toISOString(), source_ids: ['s1'] };
  await sql(`insert into public.opportunity_releases(id,source_sha256,record_count) values($1,repeat('a',64),1)`, [release]);
  await sql(`insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,disposition,reason,reviewed_by,reviewed_at,review_until)
    values($1,'tender',$2,$3,repeat('b',64),'published','Synthetic evidence approved for local E2E',gen_random_uuid(),now(),now()+interval '20 days')`, [release, id, payload]);
  await sql(`insert into public.opportunity_sources(release_id,source_id,payload) values($1,'s1',$2)`, [release, { url: SOURCE }]);
});

test.afterAll(async () => {
  await sql(`delete from public.opportunity_sources where release_id=$1`, [release]);
  await sql(`delete from public.opportunity_research where release_id=$1`, [release]);
  await sql(`delete from public.opportunity_releases where id=$1`, [release]);
});

test('signed-out preview shows approved fields only and sign-in returns to the same opportunity', async ({ page }) => {
  const res = await page.goto(path);
  expect(res!.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1, name: `Synthetic public tender ${id}` })).toBeVisible();
  await expect(page.getByTestId('public-opportunity')).toContainText('Synthetic Authority');
  await expectNoHorizontalScroll(page);
  // The gate is the server's: restricted text is not in the response at all.
  const html = await res!.text();
  expect(html).not.toContain(SECRET);
  expect(html).not.toContain(SOURCE);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`${path}$`));
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /^index/);
  await expect(page.getByTestId('gov-gate').getByRole('link', { name: msg('en', 'pubopp.gate.register') })).toHaveAttribute('href', `/en/signup?next=${encodeURIComponent(path)}`);

  await page.getByTestId('gov-gate').getByRole('link', { name: msg('en', 'pubopp.gate.signIn') }).click();
  await expect(page.getByTestId('why-opportunity')).toBeVisible();
  const user = await createUser('r-pub-return');
  await page.locator('#email').fill(user.email);
  await page.locator('#password').fill(user.password);
  await page.locator('main form button[type=submit]').click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByText(SECRET)).toBeVisible();
});

test('registering from the preview returns to the same opportunity after email confirmation', async ({ page }) => {
  await page.goto(path);
  await page.getByTestId('gov-gate').getByRole('link', { name: msg('en', 'pubopp.gate.register') }).click();
  await expect(page.getByTestId('why-opportunity')).toBeVisible();
  const email = uniqEmail('r-pub-new');
  await page.locator('#displayName').fill('Synthetic Visitor');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(strongPassword());
  await page.locator('#acceptTerms').check();
  await page.locator('#acceptPrivacy').check();
  await page.locator('main form button[type=submit]').click();
  await expect(page).toHaveURL(/\/signup\/check-email/);
  await confirmEmailUi(page, email);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByText(SECRET)).toBeVisible();
});

test('hub: categories with records, search, card to preview to sign-in and back to the opportunity', async ({ page }, info) => {
  const res = await page.goto('/en/opportunities');
  expect(res!.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1, name: msg('en', 'pubopp.hub.title') })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await axeClean(page, 'public hub');
  // Only categories that have published records are offered, each with a real count.
  const cats = page.getByRole('navigation', { name: msg('en', 'pubopp.hub.categories') }).getByRole('link');
  const labels = await cats.allInnerTexts();
  expect(labels.length).toBeGreaterThan(1);
  for (const l of labels) expect(Number(l.replace(/\D+/g, ' ').trim().split(' ').pop())).toBeGreaterThan(0);
  expect(labels.join('|')).toContain(msg('en', 'pubopp.type.tender'));
  const html = await res!.text();
  expect(html).not.toContain(SECRET);
  expect(html).not.toContain(SOURCE);
  // Grid columns: 1 on a phone, 3 on desktop.
  const cols = await page.locator('.xopp-grid').first().evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(cols).toBe(info.project.name === 'mobile' ? 1 : 3);
  // Search, then the card for the seeded tender.
  await page.getByRole('searchbox', { name: msg('en', 'pubopp.hub.searchLabel') }).fill(id);
  await page.getByRole('button', { name: msg('en', 'pubopp.hub.searchBtn') }).click();
  const card = page.locator('.opc', { hasText: `Synthetic public tender ${id}` }).first();
  await expect(card).toBeVisible();
  await expect(card).toContainText('Synthetic Authority');
  await card.locator('.opc-title').getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByRole('heading', { name: msg('en', 'pubopp.gate.title') })).toBeVisible();
  await expect(page.getByTestId('gov-gate')).toContainText(msg('en', 'pubopp.gate.body'));
  await expect(page.getByRole('navigation', { name: msg('en', 'pubopp.preview.breadcrumb') })).toBeVisible();
  await axeClean(page, 'public preview');
  await page.getByTestId('gov-gate').getByRole('link', { name: msg('en', 'pubopp.gate.signIn') }).click();
  const user = await createUser('r-pub-hub');
  await page.locator('#email').fill(user.email);
  await page.locator('#password').fill(user.password);
  await page.locator('main form button[type=submit]').click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByText(SECRET)).toBeVisible();
});

test('hub is localised and has no empty result for an unknown search', async ({ page }) => {
  for (const l of ['ms', 'ta'] as const) {
    await page.goto(`/${l}/opportunities`);
    await expect(page.getByRole('heading', { level: 1, name: msg(l, 'pubopp.hub.title') })).toBeVisible();
    await expect(page.locator('link[rel="alternate"][hreflang="ms"]')).toHaveCount(1);
  }
  await page.goto('/en/opportunities?q=zzzz-no-such-opportunity');
  await expect(page.getByText(msg('en', 'pubopp.hub.noMatch'))).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});

test('public feed and sitemap list the preview without restricted fields', async ({ request }) => {
  const feed = await request.get('/api/v1/public/opportunities?limit=12');
  expect(feed.status()).toBe(200);
  const body = await feed.text();
  expect(feed.headers()['access-control-allow-origin']).toBeUndefined();
  const withOrigin = await request.get('/api/v1/public/opportunities?limit=1', { headers: { origin: 'https://inok.my' } });
  expect(withOrigin.headers()['access-control-allow-origin']).toBe('https://inok.my');
  expect((await request.get('/api/v1/public/opportunities?limit=1', { headers: { origin: 'https://evil.example' } })).headers()['access-control-allow-origin']).toBeUndefined();
  expect(body).not.toContain(SECRET);
  expect(body).not.toContain('example.test/members-only');
  for (const item of JSON.parse(body).items) {
    expect(Object.keys(item).sort()).toEqual(['closes_on', 'funding_max', 'funding_min', 'location', 'provider', 'punchline', 'punchlines', 'starts_on', 'status', 'summary', 'title', 'type', 'url']);
  }
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain(path);
  expect(sitemap).toContain(path.replace('/en/', '/ms/'));
  expect(sitemap).toContain('/en/opportunities');
  expect(sitemap).not.toContain('/business-help/find');
});

test('an unknown or unpublished record is not found, and manifest icons resolve', async ({ page, request }) => {
  expect((await page.goto('/en/business-help/opportunities/tender/r-pub-does-not-exist'))!.status()).toBe(404);
  expect((await page.goto('/en/business-help/no-such-programme-here'))!.status()).toBe(404);
  await page.goto('/en/business-help/opportunities/tender/r-pub-does-not-exist');
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
  await expect(page.getByTestId('public-opportunity')).toHaveCount(0);
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status()).toBe(200);
  expect((await request.get('/favicon.ico')).status()).toBe(200);
});

test('a member still sees the full record directly', async ({ page }) => {
  await loginUi(page, await createUser('r-pub-member'), 'en');
  await page.goto(path);
  await expect(page.getByText(SECRET)).toBeVisible();
  await expect(page.getByTestId('public-opportunity')).toHaveCount(0);
});
