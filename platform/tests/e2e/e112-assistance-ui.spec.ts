import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createAdmin, call, type Admin } from './support/p5-admin';
import { createOrgAs, createUser, serviceClient, sql, uniq, type TestUser } from './support/db';
import { msg } from './support/i18n';
import { axeClean } from './support/p5-buyer';
import { loginUi, openWizardStep } from './support/ui';

// E112: the Government Assistance pages. Synthetic programmes in the local database only. With BEFORE=1 only the screenshots are
// taken (used once against the previous design); otherwise search, needs, statuses, saving and links are checked as well.
const BEFORE = process.env.BEFORE === '1';
const shots = process.env.UI_SHOTS ?? path.join('test-results', 'assistance-ui');
const tag = uniq('g112').replace(/-/g, '').slice(-6);
const t = (k: string, L: 'en' | 'ms' | 'ta' = 'en') => msg(L, `gov.${k}`);

let admin: Admin;
let owner: TestUser;
let orgId = '';
let sourceId = '';
const slug: Record<string, string> = {};
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function publish(key: string, candidate: Record<string, unknown>) {
  const q = await serviceClient().rpc('gov_submit_candidate', { p_source: sourceId, p_result: null, p_external_key: key, p_candidate: { info_url: 'https://fixture.example.test/' + key, application_status: 'open', extraction_status: 'complete', currency: 'MYR', ...candidate } });
  expect(q.error).toBeNull();
  const proposal = (await sql<{ id: string }>(`select id from public.gov_change_proposals where source_id = $1 and external_key = $2 and status = 'pending'`, [sourceId, key]))[0]!.id;
  await call(admin.client, 'gov_decide_proposal', { p_proposal: proposal, p_decision: 'approve', p_reason: 'synthetic fixture for local test' });
  slug[key] = (await sql<{ slug: string }>(`select slug from public.gov_programmes where source_id = $1 and external_key = $2`, [sourceId, key]))[0]!.slug;
}

test.beforeAll(async () => {
  test.setTimeout(240_000);
  admin = await createAdmin('admin_super', 'g112adm');
  await sql(`update public.gov_settings set enabled = true where key = 'publishing_enabled'`);
  const agency = (await sql<{ id: string }>(`insert into public.gov_agencies(code,name,domain) values ($1,$2,'fixture.example.test') returning id`, [`G2${tag.toUpperCase()}`, `Sample Agency ${tag}`]))[0]!.id;
  sourceId = (await sql<{ id: string }>(
    `insert into public.gov_sources(agency_id,name,source_type,adapter,allowed_hosts,approved_urls,enabled,freshness_hours)
     values ($1,$2,'manual','manual','{fixture.example.test}','{}',false,720) returning id`,
    [agency, `Source ${tag}`],
  ))[0]!.id;
  const rules = [{ field: 'citizenship', op: 'eq', value: 'malaysian', quote: 'Malaysian citizens' }];
  await publish('equip', { name: `Sample Equipment Grant ${tag}`, description: 'Test programme. Helps small firms buy production equipment and machinery.', funding_type: 'grant', amount_max: '50000', opportunity_type: 'grant', funding_purposes: ['equipment'], closes_on: day(20), application_channel: 'online', application_url: 'https://fixture.example.test/apply', documents: ['Business registration certificate'], rules });
  await publish('loan', { name: `Sample Working Capital Financing ${tag}`, description: 'Test programme. Repayable financing for day to day costs.', funding_type: 'financing', amount_min: '5000', amount_max: '100000', opportunity_type: 'government_financing', funding_purposes: ['working_capital'], repayment_required: true, rules });
  await publish('train', { name: `Sample Export Readiness Training ${tag}`, description: 'Test programme. Short course on preparing to sell abroad.', funding_type: 'training', opportunity_type: 'training', funding_purposes: ['training', 'export'], application_status: 'upcoming', opens_on: day(40), closes_on: day(90), rules });
  await publish('old', { name: `Sample Renovation Subsidy ${tag}`, description: 'Test programme whose closing date has passed.', funding_type: 'subsidy', funding_purposes: ['renovation'], closes_on: day(-5), rules });
  await publish('stale', { name: `Sample Digitalisation Matching Grant ${tag}`, description: 'Test programme not checked recently.', funding_type: 'grant', funding_purposes: ['digitalisation'], rules });
  await sql(`update public.gov_programmes set last_checked_at = now() where source_id = $1`, [sourceId]);
  await sql(`update public.gov_programmes set last_checked_at = now() - interval '60 days' where source_id = $1 and external_key = 'stale'`, [sourceId]);
  owner = await createUser('g112-owner');
  orgId = await createOrgAs(owner, 'business', `Sample Bakery ${tag}`);
});

test.afterAll(async () => {
  await sql(`update public.gov_settings set enabled = false where key = 'publishing_enabled'`);
  await sql(`update public.gov_programmes set publication_state = 'archived' where source_id = $1`, [sourceId]);
});

const card = (page: Page, key: string) => page.locator(`[data-programme="${slug[key]}"]`);
const shot = (page: Page, project: string, name: string) => page.screenshot({ path: path.join(shots, `${project}-${name}.png`), fullPage: true });
// Other suites leave their own programmes published, so counts cover only the ones made here.
const mine = (page: Page) => page.locator(`[data-programme*="-${tag}"]`);
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

test('E112 member: browse, filter by need, honest statuses, programme page', async ({ page }, info) => {
  await loginUi(page, await createUser('g112-member'), 'en');
  await page.goto(`/en/business-help?q=${tag}`);
  await expect(card(page, 'equip')).toBeVisible();
  await shot(page, info.project.name, '01-list');
  await page.goto(`/en/business-help/${slug.equip}`);
  await shot(page, info.project.name, '03-detail');
  if (BEFORE) return;

  await page.goto(`/en/business-help?q=${tag}`);
  await expect(card(page, 'equip')).toContainText(t('pstatus.closing_soon'));
  await expect(card(page, 'loan')).toContainText(t('pstatus.open'));
  await expect(card(page, 'train')).toContainText(t('pstatus.upcoming'));
  await expect(card(page, 'old')).toContainText(t('pstatus.closed'));
  await expect(card(page, 'stale')).toContainText(t('pstatus.check'));
  await expect(card(page, 'stale')).not.toContainText(t('pstatus.open'));
  await expect(page.locator('main')).not.toContainText(/re-?check|checking again|No dates published|Amount not published/i);
  await noSideScroll(page);
  await axeClean(page, 'en assistance list');

  // Every need filters on what the provider published, and removing its chip removes the filter.
  const expected: Record<string, string[]> = { equipment: ['equip'], grants: ['equip', 'old', 'stale'], financing: ['loan'], working_capital: ['loan'], renovation: ['old'], digitalisation: ['stale'], training: ['train'], export: ['train'], expansion: [] };
  for (const [need, keys] of Object.entries(expected)) {
    await page.goto(`/en/business-help?need=${need}&q=${tag}`);
    await expect(mine(page)).toHaveCount(keys.length);
    for (const k of keys) await expect(card(page, k)).toBeVisible();
  }
  await page.goto(`/en/business-help?need=equipment&q=${tag}`);
  await page.locator('.afc-chip', { hasText: t('opps.need.equipment') }).click();
  await expect(mine(page)).toHaveCount(5);

  await page.locator('#gh-q').fill(`Working Capital ${tag}`);
  await page.getByRole('button', { name: t('hub.searchButton'), exact: true }).click();
  await expect(mine(page)).toHaveCount(1);
  await page.goto(`/en/business-help?status=closed&q=${tag}`);
  await expect(mine(page)).toHaveCount(1);
  await expect(card(page, 'old')).toBeVisible();

  // Sorted by closing date the passed one is last. Categories narrow to one type and the list view keeps every card.
  await page.goto(`/en/business-help?q=${tag}`);
  await expect(mine(page).last()).toHaveAttribute('data-programme', slug.old!);
  await page.locator('[data-category="financing"]').click();
  await expect(mine(page)).toHaveCount(1);
  await page.goto(`/en/business-help?q=${tag}&view=list&sort=name`);
  await expect(mine(page)).toHaveCount(5);
  await noSideScroll(page);

  await card(page, 'equip').getByRole('link').first().click();
  await expect(page.getByRole('heading', { level: 1, name: `Sample Equipment Grant ${tag}` })).toBeVisible();
  await expect(page.getByRole('link', { name: t('detail.applyLink') })).toHaveAttribute('href', 'https://fixture.example.test/apply');
  await expect(page.locator('section[aria-labelledby="gov-src-h"] a')).toHaveAttribute('href', 'https://fixture.example.test/equip');
  await expect(page.locator('main')).toContainText('Business registration certificate');
  await noSideScroll(page);
  await axeClean(page, 'en programme');
  await page.goto(`/en/business-help/${slug.stale}`);
  await expect(page.locator('main')).toContainText(t('detail.stale'));
  await expect(page.locator('main')).not.toContainText(/re-?check/i);

  for (const L of ['ms', 'ta'] as const) {
    await page.goto(`/${L}/business-help?q=${tag}`);
    await expect(page.getByRole('heading', { level: 1, name: t('opps.title', L) })).toBeVisible();
    await expect(card(page, 'equip')).toContainText(t('pstatus.closing_soon', L));
    await noSideScroll(page);
    await axeClean(page, `${L} assistance list`);
    await shot(page, info.project.name, `04-list-${L}`);
  }
});

test('E112 owner: recommendations with reasons, save persists', async ({ page }, info) => {
  await loginUi(page, owner, 'en');
  await page.goto(`/en/business-help/find?org=${orgId}`);
  await openWizardStep(page, 1);
  await page.getByLabel(t('hub.w.n.equipment'), { exact: true }).check();
  await openWizardStep(page, 3);
  await page.locator('#gp-citizenship').selectOption('malaysian');
  await page.getByRole('button', { name: t('find.save') }).click();
  await expect(page.getByText(t('find.saved'))).toBeVisible();

  await page.goto('/en/business-help?tab=recommended');
  await expect(card(page, 'equip')).toBeVisible();
  await shot(page, info.project.name, '02-recommended');
  if (BEFORE) return;
  await expect(card(page, 'equip').locator('[data-reason="purpose"]')).toContainText(msg('en', 'gov.biz.interest.equipment'));
  await expect(card(page, 'old')).toHaveCount(0);
  await expect(page.locator('#ws-content').getByRole('link', { name: t('hub.find'), exact: true })).toHaveAttribute('href', new RegExp(`/business-help/find\\?org=${orgId}`));
  await noSideScroll(page);
  await axeClean(page, 'en recommended');

  await card(page, 'equip').getByRole('button', { name: new RegExp(`^${t('card.save')}`) }).click();
  await expect(card(page, 'equip').getByRole('button', { name: new RegExp(`^${t('card.remove')}`) })).toBeVisible();
  await page.goto('/en/business-help?tab=saved');
  await expect(card(page, 'equip')).toBeVisible();
  await expect(mine(page)).toHaveCount(1);
  await page.goto(`/en/business-help/${slug.equip}?org=${orgId}`);
  await expect(page.getByRole('link', { name: t('detail.reminder') })).toBeVisible();
});
