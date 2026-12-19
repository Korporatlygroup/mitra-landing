import { expect, test, type Page } from '@playwright/test';
import { createOrgAs, createUser, sql, uniq, type TestUser } from './support/db';
import { msg } from './support/i18n';
import { axeClean, makeReviewer } from './support/p5-buyer';
import { expectNoHorizontalScroll, loginUi, closeDirectoryFilters, openDirectoryFilters } from './support/ui';

// E113 Directory: search, country list, all-categories dialog, halal filter, public profile, and the owner's category, country and halal fields.
const t = (k: string, v: Record<string, string> = {}) => msg('en', k, v);
const tag = uniq('dirx');
const CERT = `Sample Nasi Corner ${tag}`;
const SELF = `Sample Kuih House ${tag}`;
const QUIET = `Sample Juice Bar ${tag}`;
const ABROAD = `Sample Box Works ${tag}`;
let slugs: Record<string, string> = {};

const as = (id: string, body: string, aal = 'aal1') =>
  sql(`do $do$ begin perform set_config('request.jwt.claims', json_build_object('sub', '${id}', 'role', 'authenticated', 'aal', '${aal}')::text, true); set local role authenticated; ${body} end $do$`);

async function publish(reviewerId: string, name: string, over: Record<string, unknown>, service: string): Promise<void> {
  const owner = await createUser('e113');
  const org = await createOrgAs(owner, 'business', name);
  const profile = { business_name: name, registration_status: 'registered', ssm_number: '202600000001', business_type: 'sdn_bhd', contact_phone: '+60 3 0000 0000', contact_email: 'sample@example.test', description: `Sample business for local testing: ${service.toLowerCase()} in small batches.`, ...over };
  const category = (over.category_slugs as string[])[0];
  const draft = { headline: `${service} made to order`, description: profile.description, services: [{ name: service, category_slug: category, nationwide: !over.state, areas: over.state ? [over.state] : [] }], portfolio: [], show_phone: false };
  await as(owner.id, `perform public.save_business_profile('${org}', $j$${JSON.stringify(profile)}$j$::jsonb); perform public.save_listing_draft('${org}', $j$${JSON.stringify(draft)}$j$::jsonb, 0); perform public.submit_listing('${org}', 1);`);
  await as(reviewerId, `perform public.review_listing('${org}', 'approve', null, 1);`, 'aal2');
  const [row] = await sql<{ slug: string }>(`select slug from public.business_listings where org_id = $1`, [org]);
  slugs = { ...slugs, [name]: row!.slug };
}

const card = (page: Page, name: string) => page.locator('a.lcard-link').filter({ hasText: name });

async function openDirectory(page: Page, query = ''): Promise<void> {
  await page.goto(`/en/directory${query}`, { waitUntil: 'networkidle' });
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const reviewer = await makeReviewer();
  const id = reviewer.user.id;
  await publish(id, CERT, { category_slugs: ['restaurants', 'catering'], country: 'MY', state: 'Selangor', district: 'Klang', halal_status: 'certified_declared', halal_issuer: 'Sample Issuer', halal_cert_ref: 'SAMPLE-001', halal_expiry: '2031-12-31' }, 'Nasi lemak packs');
  await publish(id, SELF, { category_slugs: ['bakery', 'catering'], country: 'MY', state: 'Perak', district: 'Ipoh', halal_status: 'self_declared_suitable' }, 'Traditional kuih');
  await publish(id, QUIET, { category_slugs: ['beverages', 'catering'], country: 'MY', state: 'Johor' }, 'Fruit juice');
  await publish(id, ABROAD, { category_slugs: ['packaging-plastics'], country: 'SG', region: 'Central Region' }, 'Printed boxes');
});

// The fixtures leave the public directory again (other suites share this database).
test.afterAll(async () => {
  await sql(`update public.business_listings set live_status = 'unpublished' where live_name like $1`, [`Sample % ${tag}`]);
});

test('E113 search, country and state are in the address and change the results', async ({ page }) => {
  await openDirectory(page);
  await page.locator('#q').fill(tag);
  await page.getByRole('button', { name: t('dir.search'), exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`q=${tag}`));
  for (const name of [CERT, SELF, QUIET]) await expect(card(page, name)).toBeVisible();
  await expect(card(page, ABROAD)).toHaveCount(0); // Malaysia is the default country

  // a service name finds the business
  await page.locator('#q').fill('Traditional kuih');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/q=Traditional/);
  await expect(card(page, SELF)).toBeVisible();
  await page.goto(`/en/directory?q=${tag}`, { waitUntil: 'networkidle' });

  // keyboard: type part of a country's name, choose it with Enter
  await openDirectoryFilters(page);
  const country = page.getByRole('combobox', { name: t('uiDir.country') });
  await expect(country).toHaveValue('Malaysia');
  await country.click();
  await country.fill('singa');
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(1);
  await country.press('Enter');
  await expect(page).toHaveURL(/country=SG/);
  await expect(card(page, ABROAD)).toBeVisible();
  await expect(card(page, ABROAD)).toContainText('Central Region, Singapore');
  await expect(card(page, CERT)).toHaveCount(0);
  await expect(page.locator('#state')).toHaveCount(0); // states belong to Malaysia

  // Escape keeps the choice, unknown text says so
  await country.click();
  await country.fill('qqq');
  await expect(page.getByText(t('uiDir.countryNone'))).toBeVisible();
  await country.press('Escape');
  await expect(country).toHaveValue('Singapore');

  // remove the country filter, then use the state list
  await closeDirectoryFilters(page);
  await page.getByRole('link', { name: t('uiDir.remove', { name: 'Singapore' }) }).click();
  await expect(card(page, CERT)).toBeVisible();
  await openDirectoryFilters(page);
  await page.locator('#state').selectOption('Selangor');
  await expect(page).toHaveURL(/state=Selangor/);
  await expect(card(page, SELF)).toHaveCount(0);
  await expect(card(page, CERT)).toBeVisible();
  await closeDirectoryFilters(page);
  await expectNoHorizontalScroll(page);

  // nothing found: useful next steps
  await openDirectory(page, `?q=${tag}-none`);
  await expect(page.getByRole('heading', { name: t('dir.noneTitle') })).toBeVisible();
  await page.getByRole('link', { name: t('uiDir.emptyAllCountries') }).click();
  await expect(page).toHaveURL(/country=all/);
});

test('E113 the categories dialog searches, selects several, clears, applies and returns focus', async ({ page }) => {
  await openDirectory(page, `?q=${tag}`);
  await openDirectoryFilters(page);
  const open = page.locator('#dir-cats');
  await open.click();
  const dialog = page.getByRole('dialog', { name: t('uiDir.dialogTitle') });
  await expect(dialog).toBeVisible();
  expect(await dialog.getByRole('checkbox').count()).toBeGreaterThanOrEqual(100);
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished))); // the fade-in would read as low contrast
  await axeClean(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();

  await open.click();
  const search = dialog.getByRole('searchbox', { name: t('uiDir.dialogSearch') });
  await search.fill('zzzz');
  await expect(dialog.getByRole('status')).toHaveText(t('uiDir.dialogNone'));
  await search.fill('baker');
  await dialog.getByRole('checkbox', { name: new RegExp(`^${t('categories.bakery')}`) }).check();
  await search.fill('packag');
  await dialog.getByRole('checkbox', { name: new RegExp(`^${t('categories.packaging-plastics')}`) }).check();
  await expect(dialog.getByText(t('uiDir.selectedCount', { n: '2' }))).toBeVisible();
  await dialog.getByRole('button', { name: t('uiDir.clear'), exact: true }).click();
  await expect(dialog.getByText(t('uiDir.selectedCount', { n: '0' }))).toBeVisible();
  await search.fill('');
  await dialog.getByRole('checkbox', { name: new RegExp(`^${t('categories.bakery')}`) }).check();
  await dialog.getByRole('checkbox', { name: new RegExp(`^${t('categories.beverages')}`) }).check();
  await dialog.getByRole('button', { name: t('uiDir.apply'), exact: true }).click();
  await expect(page).toHaveURL(/category=bakery&category=beverages|category=beverages&category=bakery/);
  await expect(card(page, SELF)).toBeVisible();
  await expect(card(page, QUIET)).toBeVisible();
  await expect(card(page, CERT)).toHaveCount(0);

  // a second category of a business finds it too
  await openDirectory(page, `?q=${tag}&category=catering`);
  for (const name of [CERT, SELF, QUIET]) await expect(card(page, name)).toBeVisible();
});

test('E113 the halal filter appears for food only, leaves out businesses that said nothing, and the profile says who declared it', async ({ page }) => {
  await openDirectory(page, `?q=${tag}`);
  await expect(page.locator('#halal')).toHaveCount(0);
  await openDirectory(page, `?country=SG&category=packaging-plastics&halal=non_halal`);
  await expect(page.locator('#halal')).toHaveCount(0); // not a food category: the filter is dropped, not applied unseen
  await expect(card(page, ABROAD)).toBeVisible();

  await openDirectory(page, `?q=${tag}&category=catering`);
  await openDirectoryFilters(page);
  await page.locator('#halal').selectOption('halal');
  await expect(page).toHaveURL(/halal=halal/);
  await expect(card(page, CERT)).toBeVisible();
  await expect(card(page, SELF)).toBeVisible();
  await expect(card(page, QUIET)).toHaveCount(0);
  await expect(card(page, CERT)).toContainText(t('uiDir.halalChip.halal'));
  await page.locator('#halal').selectOption('non_halal');
  await expect(page).toHaveURL(/halal=non_halal/);
  for (const name of [CERT, SELF, QUIET]) await expect(card(page, name)).toHaveCount(0); // saying nothing is not "non-halal"
  await page.locator('#halal').selectOption('');
  await expect(card(page, QUIET)).toContainText(t('uiDir.halalChip.unspecified'));
  await closeDirectoryFilters(page);
  await expectNoHorizontalScroll(page);
  await axeClean(page);

  await page.goto(`/en/directory/${slugs[CERT]}`);
  const halal = page.getByTestId('halal-declaration');
  await expect(halal).toContainText(t('uiDir.halalCard.certified_declared'));
  await expect(halal).toContainText('SAMPLE-001');
  await expect(halal).toContainText(t('uiDir.halalNote'));
  await expect(page.getByText([t('categories.restaurants'), t('categories.catering')].join(', '))).toBeVisible();
  await page.goto(`/en/directory/${slugs[QUIET]}`);
  await expect(page.getByTestId('halal-declaration')).toHaveCount(0);
});

test('E113 the owner sets three categories, a halal declaration and a country in the existing profile steps', async ({ page }) => {
  test.setTimeout(180_000);
  const owner: TestUser = await createUser('e113-owner');
  const org = await createOrgAs(owner, 'business', `Sample Owner ${tag}`);
  await loginUi(page, owner, 'en');
  const step = (n: number) => `/en/orgs/${org}/business/onboarding?step=${n}`;
  await page.goto(step(1), { waitUntil: 'networkidle' });
  await page.locator('#category_slug').selectOption('tailoring-apparel');
  await expect(page.getByTestId('halal-fields')).toHaveCount(0);
  await page.getByRole('button', { name: t('uiDir.addCategory') }).click();
  const dialog = page.getByRole('dialog', { name: t('uiDir.dialogTitle') });
  await dialog.getByRole('checkbox', { name: new RegExp(`^${t('categories.bakery')}`) }).check();
  await dialog.getByRole('checkbox', { name: new RegExp(`^${t('categories.catering')}`) }).check();
  await expect(dialog.getByRole('checkbox', { name: new RegExp(`^${t('categories.beverages')}`) })).toBeDisabled(); // three at most
  await dialog.getByRole('button', { name: t('uiDir.apply'), exact: true }).click();
  await expect(page.locator('#category_slug')).toHaveValue('tailoring-apparel');
  await page.locator('#halal_status').selectOption('certified_declared');
  await page.locator('#halal_issuer').fill('Sample Issuer');
  await page.locator('input[name=registered][value=no]').check();
  await page.locator('main form button[type=submit]').first().click();
  await expect(page).toHaveURL(/step=2|step=3/);
  const cats = await sql<{ slug: string }>(`select c.slug from public.business_profile_categories b join public.business_categories c on c.id = b.category_id where b.org_id = $1 order by b.position`, [org]);
  expect(cats.map((c) => c.slug)).toEqual(['tailoring-apparel', 'bakery', 'catering']);

  await page.goto(step(3), { waitUntil: 'networkidle' });
  const country = page.getByRole('combobox', { name: t('uiDir.operatingCountry') });
  await expect(page.locator('#state')).toBeVisible();
  await country.click();
  await country.fill('india');
  await page.getByRole('listbox').getByRole('option', { name: 'India', exact: true }).click();
  await expect(page.locator('#state')).toHaveCount(0);
  await page.locator('#region').fill('Tamil Nadu');
  await page.locator('main form button[type=submit]').first().click();
  await expect(page).toHaveURL(/step=4/);
  const [p] = await sql(`select country, region, state, halal_status, halal_issuer from public.business_profiles where org_id = $1`, [org]);
  expect(p).toMatchObject({ country: 'IN', region: 'Tamil Nadu', state: null, halal_status: 'certified_declared', halal_issuer: 'Sample Issuer' });
  await page.goto(`/en/orgs/${org}/business/listing`);
  await expect(page.getByRole('heading', { name: t('uiDir.listingCats') })).toBeVisible();
  await expectNoHorizontalScroll(page);
});
