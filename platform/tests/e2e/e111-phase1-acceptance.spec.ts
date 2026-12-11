import { expect, test } from '@playwright/test';
import posts from '../fixtures/phase1-opportunities.json' with { type: 'json' };
import acceptance from '../fixtures/phase1-acceptance.json' with { type: 'json' };
import { createOrgAs, createUser, sql, uniq } from './support/db';
import { msg } from './support/i18n';
import { actorGoto, createAdmin } from './support/p5-admin';
import { axeClean } from './support/p5-buyer';
import { shot } from './support/qa-evidence';
import { expectNoHorizontalScroll, loginUi } from './support/ui';

const t = (k: string) => msg('en', k);
const CRON = process.env.E2E_CRON_SECRET ?? 'e2e-cron-secret-0123456789abcdef';

type Profile = (typeof acceptance.profiles)[number];
/** Posts the source re-check put on hold (for example a programme that has closed) are never published, not even in a test. */
const publishable = posts.posts.filter((p) => p.publication !== 'hold');

/** A synthetic business with exactly the answers in the fixture (setup only, local database). */
async function business(p: Profile) {
  const user = await createUser(`p111-${p.key}`);
  const org = await createOrgAs(user, 'business', `${p.name} ${uniq('x')}`);
  await sql(
    `insert into public.business_profiles (org_id, business_name, category_id, state, registration_status)
     values ($1, $2, (select id from public.business_categories where slug = $3), $4, $5::public.registration_status)`,
    [org, p.name, p.category, p.state, p.registration],
  );
  if (p.assist) {
    const columns = Object.keys(p.assist);
    await sql(`insert into public.gov_assistance_profiles (org_id, ${columns.join(', ')}) values ($1, ${columns.map((_, i) => `$${i + 2}`).join(', ')})`, [org, ...Object.values(p.assist)]);
  }
  return { ...p, user, org };
}

test('prepared opportunities reach exactly the businesses worked out beforehand', async ({ page, request }) => {
  test.setTimeout(240_000);
  const tag = uniq('p111');
  const businesses = [];
  for (const p of acceptance.profiles) businesses.push(await business(p));

  // The first opportunity is typed by an editor in the real form, conditions included; no developer step.
  const publisher = await createAdmin('admin_content', 'r111pub');
  await actorGoto(page, publisher, '/en/admin/news/new');
  const gulfood = posts.posts.find((p) => p.key === 'gulfood-2027')!;
  const gulfoodTitle = `${gulfood.title} (test ${tag})`;
  await page.getByLabel(t('news2.admin.fTitle')).fill(gulfoodTitle);
  await page.getByLabel(t('news2.admin.fSummary')).fill(gulfood.summary);
  await page.getByLabel(t('news2.admin.fBody')).fill(`${gulfood.summary}\n\nLocal test copy of a published notice. Check the provider's page.`);
  await page.getByLabel(t('news2.admin.fCategory')).selectOption(gulfood.category);
  await page.getByLabel(t('news2.admin.fDeadline')).fill(gulfood.deadline_on!);
  await page.getByLabel(t('news2.admin.fPublisher')).fill(gulfood.organiser);
  await page.getByLabel(t('news2.admin.fSourceUrl')).fill(gulfood.source_url);
  await page.getByRole('button', { name: t('gov.cond.addFirst') }).click();
  const rows = page.locator('.cond-row');
  const fill = async (i: number, field: string, choice: string | null, quote: string) => {
    const row = rows.nth(i);
    await row.getByLabel(t('gov.cond.fieldLabel')).selectOption(field);
    if (choice) await row.getByRole('checkbox', { name: choice }).check();
    await row.getByLabel(t('gov.cond.quote')).fill(quote);
  };
  const [first, second, third] = gulfood.conditions!.groups[0]!.rules;
  await fill(0, 'sector', t('gov.biz.industry.food-beverage'), first!.quote);
  await page.getByRole('button', { name: t('gov.cond.addCondition') }).click();
  await fill(1, 'halal', t('gov.biz.halalStatus.certified'), second!.quote);
  await page.getByRole('button', { name: t('gov.cond.addCondition') }).click();
  await fill(2, 'note', null, third!.quote);
  await page.getByLabel(t('news2.hubAdmin.notifyMatches')).check();
  await expectNoHorizontalScroll(page);
  await axeClean(page);
  await shot(page, { role: 'staff', journey: 'phase1', step: 'conditions', title: "Editor records the provider's conditions", expected: 'Conditions are typed without developer help', observed: 'Condition rows with provider wording', widths: [360, 1280] });
  await page.getByRole('button', { name: t('news2.admin.publish'), exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/news\/[0-9a-f-]{36}/);
  await expect(page.getByRole('heading', { name: t('gov.cond.previewTitle') })).toBeVisible();
  await shot(page, { role: 'staff', journey: 'phase1', step: 'preview', title: 'Matching preview', expected: 'Totals only', observed: 'Match, missing information and no match', widths: [360, 1280] });
  const [made] = await sql<{ id: string; slug: string; conditions: unknown }>(`select id, slug, conditions from public.news_posts where title = $1`, [gulfoodTitle]);
  expect(made!.conditions).toEqual(gulfood.conditions);

  // The rest are stored as the editor would save them.
  const slugs: Record<string, string> = { 'gulfood-2027': made!.slug };
  for (const p of publishable.filter((x) => x.key !== 'gulfood-2027')) {
    const event = p as { event_starts_on?: string; event_ends_on?: string; event_venue?: string };
    const [row] = await sql<{ slug: string }>(
      `insert into public.news_posts (title, summary, body, category, language, status, publish_at, deadline_on, source_url, publisher, conditions, notify_matches, event_starts_on, event_ends_on, event_venue, event_organiser)
       values ($1, $2, $3, $4, 'en', 'published', now(), $5, $6, $7, $8, true, $9, $10, $11, $7) returning slug`,
      [`${p.title} (test ${tag})`, p.summary, `${p.summary}\n\nLocal test copy of a published notice. Check the provider's page.`, p.category, p.deadline_on, p.source_url, p.organiser,
        p.conditions ? JSON.stringify(p.conditions) : null, event.event_starts_on ?? null, event.event_ends_on ?? null, event.event_venue ?? null],
    );
    slugs[p.key] = row!.slug;
  }
  // The scheduled job announces whatever is waiting; running it again adds nothing.
  const run = async () => expect((await request.post('/api/v1/jobs/notify', { headers: { authorization: `Bearer ${CRON}` } })).status()).toBe(200);
  await run();
  await run();

  const actual: Record<string, Record<string, boolean>> = {};
  for (const p of publishable) {
    actual[p.key] = {};
    for (const b of businesses) {
      const [n] = await sql<{ n: number }>(`select count(*)::int n from public.notifications where user_id = $1 and kind = 'news_match' and entity_id = $2`, [b.user.id, slugs[p.key]]);
      expect(n!.n, `${p.key} / ${b.key}: notices`).toBeLessThan(2);
      actual[p.key]![b.key] = n!.n === 1;
    }
  }
  const expected = Object.fromEntries(Object.entries(acceptance.expected).filter(([k]) => k in slugs).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([b, o]) => [b, o === 'match']))]));
  expect(actual).toEqual(expected);
  const [queued] = await sql<{ n: number }>(`select count(*)::int n from private.notification_email_queue q join public.notifications n on n.id = q.notification_id where n.kind = 'news_match'`);
  expect(queued!.n).toBe(0);

  // A business sees why, changes an answer, and the result follows. Aiman is not halal certified yet.
  const aiman = businesses.find((b) => b.key === 'aiman')!;
  await page.context().clearCookies();
  await loginUi(page, aiman.user);
  await page.goto(`/en/news/${made!.slug}`);
  await expect(page.getByRole('status').filter({ hasText: t('gov.cond.outcome.no_match') })).toBeVisible();
  await page.goto('/en/news?topic=for-you');
  await expect(page.locator('article', { hasText: gulfoodTitle })).toHaveCount(0);
  await page.goto('/en/business-help/find');
  await page.locator('summary', { hasText: t('gov.find.step2') }).click();
  await page.locator('summary', { hasText: t('gov.biz.more') }).click();
  await page.locator('#gp-halal').selectOption('certified');
  await page.getByRole('button', { name: t('gov.find.save') }).click();
  await expect(page).toHaveURL(/saved=1/);
  await page.goto('/en/news?topic=for-you');
  await expect(page.locator('article', { hasText: gulfoodTitle }).first()).toBeVisible();
  await page.goto(`/en/news/${made!.slug}`);
  await expect(page.getByRole('status').filter({ hasText: t('gov.cond.outcome.match') })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await axeClean(page);
  await shot(page, { role: 'business', journey: 'phase1', step: 'explanation', title: "How a business compares with the provider's conditions", expected: 'Wording of the provider and a plain result', observed: 'Match after updating the profile', widths: [360, 1280] });

  // Visitors see the provider's wording but nothing about any business.
  await page.context().clearCookies();
  await page.goto(`/en/news/${made!.slug}`);
  await expect(page.getByRole('heading', { name: t('gov.cond.providerTitle') })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: t('gov.cond.outcome.match') })).toHaveCount(0);
});
