import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createAdmin, call, type Admin } from './support/p5-admin';
import { createOrgAs, createUser, serviceClient, sql, uniq, type TestUser } from './support/db';
import { msg } from './support/i18n';
import { axeClean } from './support/p5-buyer';
import { loginUi } from './support/ui';

// E107: the management question, "I want equipment: which grants can help me?". Every programme here is a synthetic fixture,
// published through the real two-step review, in the LOCAL database only.

const tag = uniq('g107').replace(/-/g, '');
const t = (k: string, v: Record<string, string> = {}) => msg('en', `gov.${k}`, v);
const shots = path.join(import.meta.dirname, '..', '..', 'docs', 'qa-evidence-matching');

let admin: Admin;
let owner: TestUser;
let orgId: string;
let sourceId = '';
const slug: Record<string, string> = {};

async function publish(key: string, candidate: Record<string, unknown>) {
  const q = await serviceClient().rpc('gov_submit_candidate', { p_source: sourceId, p_result: null, p_external_key: key, p_candidate: { info_url: 'https://fixture.example.test/' + key, application_status: 'open', extraction_status: 'complete', ...candidate } });
  expect(q.error).toBeNull();
  const proposal = (await sql<{ id: string }>(`select id from public.gov_change_proposals where source_id = $1 and external_key = $2 and status = 'pending'`, [sourceId, key]))[0]!.id;
  await call(admin.client, 'gov_decide_proposal', { p_proposal: proposal, p_decision: 'approve', p_reason: 'synthetic fixture for local test' });
  slug[key] = (await sql<{ slug: string }>(`select slug from public.gov_programmes where source_id = $1 and external_key = $2`, [sourceId, key]))[0]!.slug;
}

test.beforeAll(async () => {
  test.setTimeout(240_000);
  admin = await createAdmin('admin_super', 'g107adm');
  await sql(`update public.gov_settings set enabled = true where key = 'publishing_enabled'`);
  const agency = (await sql<{ id: string }>(`insert into public.gov_agencies(code,name,domain) values ($1,$2,'fixture.example.test') returning id`, [`G7${tag.slice(-8).toUpperCase()}`, `Test Agency ${tag}`]))[0]!.id;
  sourceId = (await sql<{ id: string }>(
    `insert into public.gov_sources(agency_id,name,source_type,adapter,allowed_hosts,approved_urls,enabled,freshness_hours)
     values ($1,$2,'manual','manual','{fixture.example.test}','{}',false,720) returning id`,
    [agency, `Source ${tag}`],
  ))[0]!.id;
  const rule = (quote: string) => [{ field: 'citizenship', op: 'eq', value: 'malaysian', quote }];
  await publish('equip', { name: `Equipment Grant ${tag}`, funding_type: 'grant', amount_max: '50000', currency: 'MYR', opportunity_type: 'grant', funding_purposes: ['equipment'], repayment_required: false, rules: rule('Malaysian citizens') });
  await publish('loan', { name: `Working Capital Financing ${tag}`, funding_type: 'financing', opportunity_type: 'government_financing', funding_purposes: ['working_capital'], repayment_required: true, rules: rule('Malaysian citizens') });
  await publish('train', { name: `Farm Marketing Training ${tag}`, funding_type: 'training', opportunity_type: 'training', funding_purposes: ['training', 'marketing'], sectors: ['agriculture'] });
  await publish('general', { name: `General Business Financing ${tag}`, funding_type: 'financing', opportunity_type: 'bank_financing', repayment_required: true, rules: rule('Malaysian citizens') });
  await sql(`update public.gov_programmes set last_checked_at = now() where source_id = $1`, [sourceId]);
  owner = await createUser('g107-owner');
  orgId = await createOrgAs(owner, 'business', `Agro Business ${tag}`);
});

test.afterAll(async () => {
  await sql(`update public.gov_settings set enabled = false where key = 'publishing_enabled'`);
  await sql(`update public.gov_programmes set publication_state = 'archived' where source_id = $1`, [sourceId]);
});

const card = (page: Page, key: string) => page.locator(`[data-programme="${slug[key]}"]`);
const group = (page: Page, g: string) => page.locator(`[data-group="${g}"]`);

test('E107 an owner states a need and sees what answers it, with reasons, and the rest labelled as alternatives', async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: path.join(shots, `${info.project.name}-${name}.png`), fullPage: true });
  await loginUi(page, owner, 'en');
  await page.goto(`/en/business-help/find?org=${orgId}`);
  const details = page.locator('details').first();
  if ((await details.getAttribute('open')) === null) await details.locator('summary').first().click();
  await page.getByLabel(t('biz.interest.equipment'), { exact: true }).check();
  await page.locator('#gp-funding_amount').fill('30000');
  await page.getByText(t('biz.more')).click();
  await page.locator('#gp-industries-agriculture').check();
  await page.locator('#gp-target_markets-IN').check();
  await page.locator('#gp-citizenship').selectOption('malaysian');
  await shot('01-needs-form');
  await page.getByRole('button', { name: t('find.save') }).click();
  await expect(page.getByText(t('find.saved'))).toBeVisible();

  await page.goto('/en/business-help?tab=recommended');
  await expect(group(page, 'matches')).toContainText(`Equipment Grant ${tag}`);
  await expect(card(page, 'equip').locator('[data-reason="purpose"]')).toContainText(t('biz.interest.equipment'));
  await expect(card(page, 'equip').locator('[data-reason="amount_fits"]')).toBeVisible();
  await expect(card(page, 'equip')).not.toContainText(t('biz.repayable'));
  // Training and a loan published for another purpose are never offered as equipment funding.
  await expect(group(page, 'matches')).not.toContainText(`Farm Marketing Training ${tag}`);
  await expect(card(page, 'loan')).toHaveCount(0);
  await expect(group(page, 'alternative')).toContainText(`General Business Financing ${tag}`);
  await expect(card(page, 'general').locator('[data-reason="purpose_unstated"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await axeClean(page, 'en recommended');
  await shot('02-recommended-equipment');

  // All opportunities keeps everything browsable, with filters.
  await page.goto('/en/business-help');
  for (const k of ['equip', 'loan', 'train', 'general']) await expect(card(page, k)).toBeVisible();
  await page.goto('/en/business-help?purpose=working_capital');
  await expect(card(page, 'loan')).toBeVisible();
  await expect(card(page, 'equip')).toHaveCount(0);
  await shot('03-all-filtered');

  // The detail page explains the tags.
  await page.goto(`/en/business-help/${slug.equip}?org=${orgId}`);
  await expect(page.locator('main')).toContainText(t('biz.interest.equipment'));
  await shot('04-detail');
});

test('E107 honest empty state when no confirmed programme states the need', async ({ page }, info) => {
  const user = await createUser('g107-reno');
  const org = await createOrgAs(user, 'business', `Reno ${tag}`);
  await loginUi(page, user, 'en');
  await page.goto(`/en/business-help/find?org=${org}`);
  const details = page.locator('details').first();
  if ((await details.getAttribute('open')) === null) await details.locator('summary').first().click();
  await page.getByLabel(t('biz.interest.import_sourcing'), { exact: true }).check();
  await page.getByRole('button', { name: t('find.save') }).click();
  await expect(page.getByText(t('find.saved'))).toBeVisible();
  await page.goto('/en/business-help?tab=recommended');
  await expect(group(page, 'matches')).toContainText(t('biz.noMatches'));
  await page.screenshot({ path: path.join(shots, `${info.project.name}-05-empty-state.png`), fullPage: true });
});
