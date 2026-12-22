import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { createUser, sql, strongPassword, uniqEmail } from './support/db';
import { confirmEmailUi, expectNoHorizontalScroll, loginUi } from './support/ui';
import { msg } from './support/i18n';

// Public snippets, end to end: every card links to its OWN programme; signed-out -> the gate for that programme -> sign-in or registration
// -> the full programme page (not the dashboard, catalogue or home); signed-in goes straight to the full programme. Synthetic data only.
const AG = '00000000-0000-4000-8000-0000000a6001', SRC = '00000000-0000-4000-8000-0000000a6002', USR = '00000000-0000-4000-8000-0000000a6003';
const PROGS = [
  ['r-snip-cip-spark', 'CIP Spark (E2E)', 'grant', 150000, 'Conditional pre-seed support for technology development and pre-commercialisation.'],
  ['r-snip-cip-sprint', 'CIP Sprint (E2E)', 'grant', 600000, 'Conditional convertible grant for commercialising technology.'],
  ['r-snip-halal-fund', 'Halal Food Fund (E2E)', 'grant', 40000, 'Support for halal food producers. ' + 'Members-only detail follows here and goes on for a long time. '.repeat(6) + 'LONGCANARY-e151'],
  ['r-snip-micro-loan', 'Women Micro Loan (E2E)', 'financing', 30000, 'Microfinancing for women entrepreneurs.'],
] as const;
const REQ = 'members-only-requirement-e151';

test.describe.configure({ mode: 'serial' });

async function clean() {
  await sql(`set session_replication_role = replica;
    update public.gov_programmes set current_version_id = null where agency_id = '${AG}';
    delete from public.gov_programme_versions where programme_id in (select id from public.gov_programmes where agency_id = '${AG}');
    delete from public.gov_programmes where agency_id = '${AG}';
    delete from public.gov_sources where id = '${SRC}'; delete from public.gov_agencies where id = '${AG}'; delete from auth.users where id = '${USR}';
    set session_replication_role = origin;`);
}

test.beforeAll(async () => {
  await clean();
  const rows = PROGS.map(([slug, name, type, max, desc], i) => {
    const pid = `00000000-0000-4000-8000-0000000a61${String(i + 1).padStart(2, '0')}`, vid = `00000000-0000-4000-8000-0000000a62${String(i + 1).padStart(2, '0')}`;
    const data = JSON.stringify({ name, description: desc, funding_type: type, category: 'x', requirements: REQ, info_url: 'https://example.test/p', states: [] }).replace(/'/g, "''");
    return `insert into public.gov_programmes (id, source_id, agency_id, external_key, slug, name, funding_type, publication_state, verification_status, application_status, amount_max, currency, opens_on, closes_on, last_checked_at, last_verified_at)
      values ('${pid}','${SRC}','${AG}','e151-${i}','${slug}','${name}','${type}','published','verified','open',${max},'MYR',current_date-5,current_date+1,now(),now());
      insert into public.gov_programme_versions (id, programme_id, version_no, data, data_sha256, approved_by, approval_reason, detection_method) values ('${vid}','${pid}',1,'${data}'::jsonb,repeat('a',64),'${USR}','e2e','manual');
      update public.gov_programmes set current_version_id='${vid}' where id='${pid}';`;
  }).join('\n');
  await sql(`insert into auth.users (id, aud, role, email, email_confirmed_at, created_at, updated_at) values ('${USR}','authenticated','authenticated','r-snip-seed@example.test',now(),now(),now());
    insert into public.gov_agencies (id, code, name, domain) values ('${AG}','RSNIP','Sample Agency (E2E)','example.test');
    insert into public.gov_sources (id, agency_id, name, source_type, adapter, allowed_hosts, allowed_method) values ('${SRC}','${AG}','Sample source','manual','manual',array['example.test'],'manual_entry');
    ${rows}`);
});
test.afterAll(clean);

const card = (page: import('@playwright/test').Page, name: string) => page.locator('.xopp-grid > li, .xopp-latest li').filter({ has: page.getByRole('link', { name }) }).first();

test('every card links to its own programme and shows its punchline, funding and Read more', async ({ page }) => {
  await page.goto('/en/opportunities?q=E2E');
  for (const [slug, name, , max] of PROGS.slice(0, 3)) {
    const c = card(page, name);
    await expect(c).toBeVisible();
    await expect(c.locator('.opc-title a')).toHaveAttribute('href', `/en/business-help/${slug}`);
    await expect(c.getByRole('link', { name: new RegExp(msg('en', 'pubopp.card.read')) })).toHaveAttribute('href', `/en/business-help/${slug}`);
    await expect(c).toContainText(max.toLocaleString('en-US'));
  }
  await expect(page.getByText(msg('en', 'pubopp.card.read')).first()).toHaveText(/^Read more/);
  const html = await page.content();
  expect(html).not.toContain(REQ);
  await expectNoHorizontalScroll(page);
});

for (const [slug, name] of [PROGS[0], PROGS[1], PROGS[2]]) {
  test(`signed out: Read more on ${name} opens its gate, sign-in returns to that programme`, async ({ page }) => {
    await page.goto('/en/opportunities?q=E2E');
    await card(page, name).getByRole('link', { name: new RegExp(msg('en', 'pubopp.card.read')) }).click();
    await expect(page).toHaveURL(new RegExp(`/en/business-help/${slug}$`));
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    const gate = page.getByTestId('gov-gate');
    await expect(gate).toContainText(msg('en', 'pubopp.gate.title'));
    await expect(gate.getByRole('link', { name: msg('en', 'pubopp.gate.register') })).toHaveAttribute('href', `/en/signup?next=${encodeURIComponent(`/en/business-help/${slug}`)}`);
    await expect(page.locator('main')).not.toContainText(REQ);
    await gate.getByRole('link', { name: msg('en', 'pubopp.gate.signIn') }).click();
    const user = await createUser('r-snip-in');
    await page.locator('#email').fill(user.email);
    await page.locator('#password').fill(user.password);
    await page.locator('main form button[type=submit]').click();
    await expect(page).toHaveURL(new RegExp(`/en/business-help/${slug}$`));
    await expect(page.getByTestId('gov-gate')).toHaveCount(0);
  });
}

test('new registration from a card lands on that programme after email confirmation', async ({ page }) => {
  const [slug, name] = PROGS[3];
  await page.goto(`/en/business-help/${slug}`); // the hub lists the first 100 programmes; the fourth seeded one may fall outside
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.getByTestId('gov-gate').getByRole('link', { name: msg('en', 'pubopp.gate.register') }).click();
  const email = uniqEmail('r-snip-new');
  await page.locator('#displayName').fill('Synthetic Visitor');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(strongPassword());
  await page.locator('#acceptTerms').check();
  await page.locator('#acceptPrivacy').check();
  await page.locator('main form button[type=submit]').click();
  await expect(page).toHaveURL(/\/signup\/check-email/);
  await confirmEmailUi(page, email);
  await expect(page).toHaveURL(new RegExp(`/en/business-help/${slug}$`));
});

test('signed in: Read more goes straight to the full programme', async ({ page }) => {
  await loginUi(page, await createUser('r-snip-member'), 'en');
  await page.goto('/en/opportunities?q=E2E');
  const [slug, name] = PROGS[0];
  await card(page, name).getByRole('link', { name: new RegExp(msg('en', 'pubopp.card.read')) }).click();
  await expect(page).toHaveURL(new RegExp(`/en/business-help/${slug}$`));
  await expect(page.getByTestId('gov-gate')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
});

test('labels in ms, ta and zh-Hans', async ({ page }) => {
  const zh = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'messages', 'public', 'zh-Hans.json'), 'utf8')).pubopp;
  const label = (L: 'ms' | 'ta' | 'zh-Hans', k: 'read' | 'title') => (L === 'zh-Hans' ? (k === 'read' ? zh.card.read : zh.gate.title) : msg(L, k === 'read' ? 'pubopp.card.read' : 'pubopp.gate.title'));
  for (const L of ['ms', 'ta', 'zh-Hans'] as const) {
    await page.goto(`/${L}/opportunities?q=E2E`);
    await expect(card(page, PROGS[0][1]).getByRole('link', { name: new RegExp(label(L, 'read')) })).toBeVisible();
    await page.goto(`/${L}/business-help/${PROGS[0][0]}`);
    await expect(page.getByTestId('gov-gate')).toContainText(label(L, 'title'));
  }
});

test('the wall: decorative filler only, identical for every programme, no restricted text anywhere in the response', async ({ page, request }) => {
  const texts: string[] = [];
  for (const [slug, name] of [PROGS[0], PROGS[2]]) {
    const res = await request.get(`/en/business-help/${slug}`);
    const html = await res.text(); // the HTML includes the flight (RSC) payload
    for (const secret of [REQ, 'LONGCANARY-e151', 'example.test/p']) expect(html).not.toContain(secret);
    await page.goto(`/en/business-help/${slug}`);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    const wall = page.getByTestId('gov-gate');
    await expect(wall.getByRole('heading', { name: msg('en', 'pubopp.gate.title') })).toBeVisible();
    await expect(page.getByText('Unlock this opportunity')).toHaveCount(0);
    await expect(wall.locator('.xopp-wall-ghost')).toHaveAttribute('aria-hidden', 'true');
    await expect(wall.locator('.xopp-wall-ghost a, .xopp-wall-ghost button')).toHaveCount(0);
    await expect(wall.getByRole('link', { name: msg('en', 'pubopp.gate.signIn') })).toHaveAttribute('href', `/en/login?next=${encodeURIComponent(`/en/business-help/${slug}`)}`);
    texts.push(await wall.locator('.xopp-wall-ghost').innerText());
    await expect(page.locator('.xopp-intro')).not.toContainText('LONGCANARY');
    await expectNoHorizontalScroll(page);
  }
  expect(texts[0]).toBe(texts[1]);
});
