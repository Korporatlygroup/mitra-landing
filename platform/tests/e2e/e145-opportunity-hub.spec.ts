import { expect, test } from '@playwright/test';
import { createUser, sql, uniq } from './support/db';
import { loginUi } from './support/ui';

const release = uniq('hub-release');
const id = uniq('hub-event');
const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test.beforeAll(async () => {
  const payload = { title: `Synthetic Trade Expo ${id}`, provider: 'Synthetic Agency', business_use: 'Explore verified trade opportunities.',
    country: 'MY', area: 'Kuala Lumpur', sectors: ['food'], start_date: future(7), end_date: future(9),
    calendar_state: 'scheduled', venue: 'Synthetic Hall', source_ids: ['test-source'] };
  await sql(`insert into public.opportunity_releases(id,source_sha256,record_count) values($1,repeat('a',64),1)`, [release]);
  await sql(`insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,disposition,reason,reviewed_by,reviewed_at,review_until)
    values($1,'event',$2,$3,repeat('b',64),'published','Synthetic evidence approved for local E2E',gen_random_uuid(),now(),now()+interval '20 days')`, [release, id, payload]);
  await sql(`insert into public.opportunity_sources(release_id,source_id,payload) values($1,'test-source','{"url":"https://example.test/expo"}')`, [release]);
  await sql(`insert into public.opportunity_actions(release_id,action_id,record_id,parent_kind,payload,approved,review_until,reviewed_by,reviewed_at)
    values($1,'test-action',$2,'event','{"source_id":"test-source","url":"https://example.test/expo","label":"Official expo","role":"visitor"}',true,now()+interval '20 days',gen_random_uuid(),now())`, [release, id]);
});

test.afterAll(async () => {
  await sql(`delete from public.opportunity_actions where release_id=$1`, [release]);
  await sql(`delete from public.opportunity_sources where release_id=$1`, [release]);
  await sql(`delete from public.opportunity_research where release_id=$1`, [release]);
  await sql(`delete from public.opportunity_releases where id=$1`, [release]);
});

test('reviewed opportunity search, detail and official action work in EN, MS and TA', async ({ page }) => {
  await loginUi(page, await createUser('opportunity-hub'), 'en');
  for (const locale of ['en', 'ms', 'ta']) {
    await page.goto(`/${locale}/business-help/opportunities?kind=event&q=${encodeURIComponent(id)}`);
    await expect(page.getByRole('heading', { name: `Synthetic Trade Expo ${id}` })).toBeVisible();
    await page.getByRole('link', { name: `Synthetic Trade Expo ${id}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/business-help/opportunities/event/${id}$`));
    await expect(page.getByRole('link', { name: /example\.test/ })).toHaveCount(2);
    await expect(page.getByRole('link', { name: /Official expo/ })).toHaveAttribute('href', 'https://example.test/expo');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  }
});
