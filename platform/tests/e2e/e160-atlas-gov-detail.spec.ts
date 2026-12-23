import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { createAdmin, call, type Admin } from './support/p5-admin';
import { createOrgAs, createUser, serviceClient, sql, uniq, type TestUser } from './support/db';
import { msg } from './support/i18n';
import { axeClean } from './support/p5-buyer';
import { loginUi, openWizardStep } from './support/ui';

// E160: the Government Assistance programme page and its catalogue surfaces (Atlas pages 2-4). Synthetic programmes in the local
// database only. Checks the editorial detail (photo, facts, sections, action panel), that the eligibility features are all still
// there (action panel entry, assessment, finder, match indicators on cards), and that every card carries a licensed photograph.
// With UI_SHOTS set it also writes screenshots at 1440, 768 and 390 pixels in four languages.
const shots = process.env.UI_SHOTS ?? '';
const tag = uniq('g160').replace(/-/g, '').slice(-6);
// Simplified Chinese strings for the new sections live in messages/gov/zh-Hans.json; read them directly (the shared helper needs every area file).
const zhGov = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'messages', 'gov', 'zh-Hans.json'), 'utf8')) as Record<string, unknown>;
const t = (k: string, L: 'en' | 'ms' | 'ta' | 'zh-Hans' = 'en'): string =>
  L === 'zh-Hans' ? (`gov.${k}`.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], zhGov) as string) : msg(L, `gov.${k}`);

let admin: Admin;
let owner: TestUser;
let orgId = '';
let sourceId = '';
const release = uniq('g160rel');
const eventId = uniq('g160ev');
const tenderId = uniq('g160td');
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
  admin = await createAdmin('admin_super', 'g160adm');
  await sql(`update public.gov_settings set enabled = true where key = 'publishing_enabled'`);
  const agency = (await sql<{ id: string }>(`insert into public.gov_agencies(code,name,domain) values ($1,$2,'fixture.example.test') returning id`, [`G6${tag.toUpperCase()}`, `Sample Enterprise Agency ${tag}`]))[0]!.id;
  sourceId = (await sql<{ id: string }>(
    `insert into public.gov_sources(agency_id,name,source_type,adapter,allowed_hosts,approved_urls,enabled,freshness_hours)
     values ($1,$2,'manual','manual','{fixture.example.test}','{}',false,720) returning id`,
    [agency, `Source ${tag}`],
  ))[0]!.id;
  const rules = [
    { field: 'citizenship', op: 'eq', value: 'malaysian', quote: 'Malaysian citizens' },
    { field: 'note', op: 'note', quote: 'Business registered with SSM for at least six months' },
    { field: 'note', op: 'note', quote: 'Not a recipient of another grant for the same equipment' },
  ];
  await publish('grant', {
    name: `Sample Equipment Modernisation Grant ${tag}`,
    description: 'A matching grant that helps small food and manufacturing businesses buy production equipment and machinery, so they can raise output and quality without taking on debt.',
    funding_type: 'grant', amount_min: '10000', amount_max: '50000', opportunity_type: 'grant', funding_purposes: ['equipment', 'machinery', 'digitalisation'],
    beneficiary_type: 'entrepreneur', sectors: ['food-beverage', 'manufacturing'], states: ['Selangor', 'Johor'], restricted_to: ['women'],
    closes_on: day(20), application_channel: 'online', application_url: 'https://fixture.example.test/apply',
    documents: ['Business registration certificate (SSM)', 'Latest six months of bank statements', 'Quotation from the equipment supplier', 'Business premises licence'],
    terms: [{ label: 'Use of funds', text: 'Funds may only be used for the equipment named in the approved application.' }, { label: 'Reporting', text: 'Recipients submit a short progress report within six months of payment.' }],
    rules,
  });
  await publish('loan', { name: `Sample Working Capital Financing ${tag}`, description: 'Repayable financing for day-to-day costs such as stock and wages.', funding_type: 'financing', amount_min: '5000', amount_max: '100000', opportunity_type: 'government_financing', funding_purposes: ['working_capital'], repayment_required: true, financing_rate: 'From 4% a year', beneficiary_type: 'both', rules });
  await publish('train', { name: `Sample Export Readiness Training ${tag}`, description: 'A short course on preparing products and paperwork to sell abroad.', funding_type: 'training', opportunity_type: 'training', funding_purposes: ['training', 'export'], application_status: 'upcoming', opens_on: day(40), closes_on: day(90), rules });
  await publish('nodata', { name: `Sample Community Programme ${tag}`, funding_type: 'other', rules: [] });
  await sql(`update public.gov_programmes set last_checked_at = now(), last_verified_at = now() where source_id = $1`, [sourceId]);
  // A reviewed trade event and tender (the other record types that share this page layout).
  await sql(`insert into public.opportunity_releases(id,source_sha256,record_count) values($1,repeat('a',64),2)`, [release]);
  const rec = (kind: string, id: string, payload: Record<string, unknown>) =>
    sql(`insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,disposition,reason,reviewed_by,reviewed_at,review_until)
      values($1,$2,$3,$4,repeat('c',64),'published','checked for local test',gen_random_uuid(),now(),now() + interval '30 days')`, [release, kind, id, payload]);
  await rec('event', eventId, { title: `Sample Food Export Fair ${tag}`, provider: 'Sample Trade Body', summary: 'A three-day trade fair for food and beverage exporters with buyer meetings.', venue: 'Sample Convention Centre', area: 'Kuala Lumpur', country: 'MY', start_date: day(30), end_date: day(32), sectors: ['food-beverage'] });
  await rec('tender', tenderId, { title: `Sample Catering Services Tender ${tag}`, provider: 'Sample Ministry', summary: 'Supply of catering services for government training centres.', requirements: 'Registered supplier with a valid licence.', closes_at: new Date(Date.now() + 25 * 86_400_000).toISOString(), country: 'MY' });
  owner = await createUser('g160-owner');
  orgId = await createOrgAs(owner, 'business', `Sample Bakery ${tag}`);
});

test.afterAll(async () => {
  await sql(`delete from public.opportunity_research where release_id = $1`, [release]);
  await sql(`delete from public.opportunity_releases where id = $1`, [release]);
  await sql(`update public.gov_settings set enabled = false where key = 'publishing_enabled'`);
  await sql(`update public.gov_programmes set publication_state = 'archived' where source_id = $1`, [sourceId]);
});

const card = (page: Page, key: string) => page.locator(`[data-programme="${slug[key]}"]`);
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
const WIDTHS = [{ w: 1440, h: 900 }, { w: 768, h: 1024 }, { w: 390, h: 844 }] as const;
async function shoot(page: Page, group: string, name: string, locale: string) {
  if (!shots) return;
  for (const { w, h } of WIDTHS) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(shots, group, `${name}-${locale}-${w}.png`), fullPage: true });
  }
}

test('E160 detail: editorial page keeps every eligibility entry point and every card has a photograph', async ({ page }) => {
  test.setTimeout(240_000);
  await loginUi(page, owner, 'en');
  // The owner answers the finder once, so the assessment and the match indicators are live.
  await page.goto(`/en/business-help/find?org=${orgId}`);
  await page.locator('.lang-fab-btn[data-hydrated]').waitFor(); // the page is interactive before the form is used
  await openWizardStep(page, 1);
  await page.getByLabel(t('hub.w.n.equipment'), { exact: true }).check();
  await openWizardStep(page, 3);
  await page.locator('#gp-citizenship').selectOption('malaysian');
  await page.getByRole('button', { name: t('find.save') }).click();
  await expect(page.getByText(t('find.saved'))).toBeVisible();

  // Catalogue: eligibility entry points (finder, recommended), match indicators and a photograph on every card.
  await page.goto(`/en/business-help?q=${tag}`);
  await expect(page.locator('#ws-content').getByRole('link', { name: t('hub.find'), exact: true })).toBeVisible();
  await expect(page.getByTestId('tab-recommended')).toBeVisible();
  for (const k of ['grant', 'loan', 'train', 'nodata']) {
    await expect(card(page, k)).toBeVisible();
    await expect(card(page, k).locator('.opc-media img')).toHaveCount(1);
  }
  await shoot(page, 'catalogue', 'browse', 'en');
  await page.goto(`/en/business-help?tab=recommended&q=${tag}`);
  await expect(card(page, 'grant')).toBeVisible();
  await expect(card(page, 'grant').locator('.opc-match')).toBeVisible();
  await page.goto(`/en/business-help/find?org=${orgId}&q=${tag}`);
  await expect(card(page, 'grant').locator('.opc-media img')).toHaveCount(1);
  await expect(card(page, 'grant')).toContainText(/./);
  await shoot(page, 'catalogue', 'finder', 'en');

  // Detail: photograph with credit, the facts, the sections and the action panel.
  await page.goto(`/en/business-help/${slug.grant}?org=${orgId}`);
  await expect(page.getByRole('heading', { level: 1, name: `Sample Equipment Modernisation Grant ${tag}` })).toBeVisible();
  await expect(page.locator('[data-testid="gdt-hero"] .xopp-media img')).toHaveCount(1);
  await expect(page.locator('[data-testid="gdt-hero"] figcaption')).toContainText(/Unsplash|Pexels/);
  await expect(page.locator('[data-testid="gdt-hero"]')).toContainText('RM 10,000');
  for (const k of ['hub.d.overview', 'hub.d.support', 'hub.d.for', 'hub.d.eligibility', 'hub.d.documents', 'hub.d.dates', 'hub.d.howto', 'hub.d.terms', 'hub.d.sourceTitle']) {
    await expect(page.getByRole('heading', { level: 2, name: t(k) })).toBeVisible();
  }
  await expect(page.locator('main')).toContainText('Quotation from the equipment supplier');
  // Documents are a checklist the member can tick; ticks persist on this device and nothing is sent anywhere.
  const docs = page.locator('.gdt-doclist');
  await expect(docs).toContainText(t('hub.d.docsProgress').replace('{done}', '0').replace('{total}', '4'));
  await docs.getByRole('checkbox', { name: /Quotation from the equipment supplier/ }).check({ force: true });
  await expect(docs).toContainText(t('hub.d.docsProgress').replace('{done}', '1').replace('{total}', '4'));
  await page.reload();
  await expect(page.locator('.gdt-doclist')).toContainText(t('hub.d.docsProgress').replace('{done}', '1').replace('{total}', '4'));
  // Eligibility is kept: the panel entry, the indicative assessment and the way to change the answers.
  await expect(page.getByRole('link', { name: t('hub.d.check'), exact: true })).toHaveAttribute('href', /#gov-match$|\/business-help\/find\?org=/);
  await expect(page.locator('#gov-match')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: t('card.check') })).toBeVisible();
  await expect(page.getByRole('link', { name: t('detail.applyOfficial') })).toHaveAttribute('href', 'https://fixture.example.test/apply');
  await expect(page.locator('.gdt-panel').getByRole('button', { name: new RegExp(`^${t('card.save')}`) })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/guaranteed|officially eligible|approved by/i);
  await noSideScroll(page);
  await axeClean(page, 'en detail');
  await shoot(page, 'detail', 'grant', 'en');
  // The programme just opened is remembered on this device and offered on the catalogue.
  await page.goto('/en/business-help');
  await expect(page.locator('.gdt-recent')).toContainText(`Sample Equipment Modernisation Grant ${tag}`);

  // Nothing is invented: a programme with almost nothing published shows no empty sections and says what is missing once.
  await page.goto(`/en/business-help/${slug.nodata}`);
  await expect(page.locator('[data-testid="gdt-hero"] .xopp-media img')).toHaveCount(1);
  await expect(page.getByTestId('not-published')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: t('hub.d.documents') })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: t('hub.d.eligibility') })).toHaveCount(0);
  await expect(page.getByRole('link', { name: t('hub.d.check'), exact: true })).toBeVisible();
  await shoot(page, 'detail', 'sparse', 'en');
  await page.goto(`/en/business-help/${slug.loan}?org=${orgId}`);
  await shoot(page, 'detail', 'financing', 'en');
  await page.goto(`/en/business-help/${slug.train}?org=${orgId}`);
  await shoot(page, 'detail', 'training', 'en');
});

test('E160 events and tenders share the page layout with a photograph and keep their own sections', async ({ page }) => {
  test.setTimeout(120_000);
  await loginUi(page, owner, 'en');
  await page.goto(`/en/business-help/opportunities/event/${eventId}`);
  await expect(page.getByRole('heading', { level: 1, name: `Sample Food Export Fair ${tag}` })).toBeVisible();
  await expect(page.locator('[data-testid="gdt-hero"] .xopp-media img')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 2, name: t('hub.d.when') })).toBeVisible();
  await noSideScroll(page);
  await axeClean(page, 'en event');
  await shoot(page, 'detail', 'event', 'en');
  await page.goto(`/en/business-help/opportunities/tender/${tenderId}`);
  await expect(page.getByRole('heading', { level: 2, name: t('hub.d.requirements') })).toBeVisible();
  await expect(page.locator('main')).toContainText(t('hub.d.tenderNote'));
  await axeClean(page, 'en tender');
  await shoot(page, 'detail', 'tender', 'en');
});

test('E160 languages: Bahasa Melayu, Tamil and Chinese read in the language and stay inside the screen', async ({ page }) => {
  test.setTimeout(240_000);
  await loginUi(page, owner, 'en');
  for (const L of ['ms', 'ta', 'zh-Hans'] as const) {
    await page.goto(`/${L}/business-help/${slug.grant}?org=${orgId}`);
    await expect(page.getByRole('heading', { level: 2, name: t('hub.d.overview', L) })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: t('hub.d.documents', L) })).toBeVisible();
    await expect(page.getByRole('link', { name: t('hub.d.check', L), exact: true })).toBeVisible();
    await noSideScroll(page);
    await axeClean(page, `${L} detail`);
    await shoot(page, 'detail', 'grant', L);
    await page.goto(`/${L}/business-help?q=${tag}`);
    await expect(card(page, 'grant').locator('.opc-media img')).toHaveCount(1);
    await noSideScroll(page);
    await shoot(page, 'catalogue', 'browse', L);
  }
});

// Short screen recordings (webm) of the key interactions, only when UI_RECORD points at a folder. Not part of the normal run.
async function record(browser: Browser, name: string, size: { width: number; height: number }, steps: (page: Page) => Promise<void>) {
  const dir = process.env.UI_RECORD!;
  fs.mkdirSync(dir, { recursive: true });
  const context = await browser.newContext({ viewport: size, recordVideo: { dir, size }, baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3471' });
  const page = await context.newPage();
  const video = page.video()!;
  await loginUi(page, owner, 'en');
  await steps(page);
  await context.close();
  fs.renameSync(await video.path(), path.join(dir, `${name}.webm`));
}

test('E160 recordings of the key interactions', async ({ browser }) => {
  test.skip(!process.env.UI_RECORD, 'set UI_RECORD to a folder to record');
  test.setTimeout(240_000);
  const flow = async (page: Page) => {
    // The first-sign-in welcome dialog is not part of this flow.
    await page.getByRole('button', { name: /Explore on my own/ }).click({ timeout: 4000 }).catch(() => undefined);
    await page.goto(`/en/business-help?org=${orgId}`);
    await expect(page.locator('.opc-media img').first()).toBeVisible();
    await page.waitForTimeout(700);
    await page.locator('[data-programme]').first().hover();
    await page.waitForTimeout(500);
    await page.goto(`/en/business-help/${slug.grant}?org=${orgId}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForTimeout(900);
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(500);
    const docs = page.locator('.gdt-doclist');
    await docs.scrollIntoViewIfNeeded();
    for (const name of [/Business registration/, /bank statements/, /Quotation/]) {
      await docs.getByRole('checkbox', { name }).check({ force: true });
      await page.waitForTimeout(450);
    }
    const acc = page.locator('.gdt-acc summary').first();
    if (await acc.count()) { await acc.scrollIntoViewIfNeeded(); await acc.click(); await page.waitForTimeout(700); }
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await page.waitForTimeout(900);
    // start from "not saved" so the recording shows the save, the confirmation and the reminder
    const panel = page.locator('.gdt-panel:visible').first();
    const remove = panel.getByRole('button', { name: new RegExp(`^${t('card.remove')}`) });
    if (await remove.count()) { await remove.click(); await page.waitForTimeout(1200); }
    await panel.getByRole('button', { name: new RegExp(`^${t('card.save')}`) }).click();
    await page.waitForTimeout(1500);
    // eligibility: the checker (or the assessment on this page) stays one tap away
    await page.getByRole('link', { name: t('hub.d.check'), exact: true }).first().click();
    await page.waitForTimeout(600);
    if (/\/business-help\/find/.test(page.url())) {
      await expect(page.locator('.opc-media img').first()).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(1200);
      await page.mouse.wheel(0, 500);
    }
    await page.waitForTimeout(1500);
    // recently viewed and saved are visible from the browse page
    await page.goto(`/en/business-help?org=${orgId}`);
    await expect(page.locator('.opc-media img').first()).toBeVisible();
    await page.waitForTimeout(900);
    await page.getByRole('link', { name: /^Saved/ }).first().click().catch(() => undefined);
    await page.waitForTimeout(1500);
  };
  // compile and cache every page first, so the recordings show the real interaction, not first-visit build time
  const warm = await browser.newContext({ viewport: { width: 1280, height: 720 }, baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3471' });
  const wp = await warm.newPage();
  await loginUi(wp, owner, 'en');
  for (const u of [`/en/business-help?org=${orgId}`, `/en/business-help/${slug.grant}?org=${orgId}`, `/en/business-help/find?org=${orgId}`, `/en/business-help/saved?org=${orgId}`]) await wp.goto(u, { waitUntil: 'networkidle' });
  await warm.close();
  await record(browser, 'programme-detail-desktop', { width: 1280, height: 720 }, flow);
  await record(browser, 'programme-detail-mobile', { width: 390, height: 844 }, flow);
});
