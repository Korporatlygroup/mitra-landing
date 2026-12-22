import { expect, test, type Page } from '@playwright/test';
import { createBusinessOwner } from './support/biz';
import { createUser, sql, uniq } from './support/db';
import { BASE_URL } from './support/env';
import { msg } from './support/i18n';
import { addMitraMember, expectNoHorizontalScroll, loginUi, openAdminWithMfa } from './support/ui';

// E141: regression tests for the UI findings of the 14 December audit (UI-001, 003, 004, 006, 007). UI-002 is in E100.
const LOCALES = ['en', 'ms', 'ta'] as const;
const PUBLIC_LOCALES = ['en', 'ms', 'ta', 'zh-Hans'] as const;
// The shared msg() helper has no zh-Hans bundles for every area yet, so the Simplified Chinese labels are written out here.
const ZH: Record<string, string> = { 'nav.opportunities': '商业机会', 'nav.insights': '商业洞察', 'nav.explore': '探索企业', 'membership.nav': '', 'dir2.verifiedLabel': 'INOK 已审核' };
const label = (l: (typeof PUBLIC_LOCALES)[number], key: string) => (l === 'zh-Hans' ? ZH[key]! : msg(l, key));
const OLD_WORDING = { en: 'Review in progress', ms: 'Semakan sedang dijalankan', ta: 'மதிப்பாய்வு நடைபெறுகிறது' } as const;

async function publishedListing(tag: string) {
  const { orgId } = await createBusinessOwner(tag);
  const name = `Kedai ${tag}`;
  const [cat] = await sql<{ id: string }>(`select id from public.business_categories order by sort limit 1`);
  await sql(`insert into public.business_profiles (org_id, business_name, category_id, state) values ($1, $2, $3, 'Selangor')`, [orgId, name, cat!.id]);
  await sql(
    `insert into public.business_listings (org_id, slug, live_status, live_name, live_category_id, live_state, live_headline, live_description, draft, published_at, live_version)
     values ($1, $2, 'published', $3, $4, 'Selangor', 'Headline', 'Description', '{}'::jsonb, now(), 1)`,
    [orgId, tag, name, cat!.id],
  );
  return { orgId, name };
}

// The public pages no longer print "Not reviewed yet" / "Reviewed by INOK": a verified business gets a small check beside its name, an unverified one gets nothing.
const RETIRED_BADGES = ['Not reviewed yet', 'Reviewed by INOK', 'Belum disemak', 'Disemak oleh INOK', 'இன்னும் மதிப்பாய்வு செய்யப்படவில்லை', 'INOK மதிப்பாய்வு செய்தது', '尚未审核', 'INOK 已审核'];

test('E141 UI-001: an unverified business shows no badge, icon or review text; a verified one shows the check', async ({ page }) => {
  const tag = uniq('e141').toLowerCase();
  const { orgId, name } = await publishedListing(tag);
  const vtag = uniq('e141v').toLowerCase();
  const verified = await publishedListing(vtag);
  await sql(`insert into public.verification_claims(org_id, claim_type, status, version, submitted_at, decided_at) values ($1,'business_registration','approved',1, now(), now())`, [verified.orgId]);
  try {
    for (const l of PUBLIC_LOCALES) {
      await page.goto(`/${l}/directory?q=${tag}`);
      const card = page.locator('a.lcard-link').filter({ hasText: name });
      await expect(card).toBeVisible();
      await expect(card.locator('[data-testid="verified-mark"]')).toHaveCount(0);
      for (const w of [...RETIRED_BADGES, ...(l === 'zh-Hans' ? [] : [OLD_WORDING[l]])]) await expect(page.locator('main')).not.toContainText(w);
      await expectNoHorizontalScroll(page);
      await page.goto(`/${l}/directory/${tag}`);
      await expect(page.locator('.profile-id')).toBeVisible();
      await expect(page.locator('.profile-id [data-testid="verified-mark"]')).toHaveCount(0);
      for (const w of RETIRED_BADGES) await expect(page.locator('main')).not.toContainText(w);

      await page.goto(`/${l}/directory?q=${vtag}`);
      const vcard = page.locator('a.lcard-link').filter({ hasText: verified.name });
      await expect(vcard.getByRole('img', { name: label(l, 'dir2.verifiedLabel') })).toHaveCount(1);
      for (const w of RETIRED_BADGES) await expect(page.locator('main')).not.toContainText(w);
      await page.goto(`/${l}/directory/${vtag}`);
      await expect(page.locator('.profile-id').getByRole('img', { name: label(l, 'dir2.verifiedLabel') })).toBeVisible();
    }
  } finally {
    await sql(`update public.business_listings set live_status = 'unpublished' where org_id = any($1::uuid[])`, [[orgId, verified.orgId]]);
  }
});

test('E141 public navigation: Business Opportunities, Business Insights, Explore Businesses and Pricing & Membership only', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile';
  for (const l of PUBLIC_LOCALES) {
    await page.goto(`/${l}`);
    const nav = page.locator('.pub-nav');
    const links = nav.locator('a.nl[href*="/"]:not([href^="http"])');
    const want: [string, string][] = [
      [`/${l}/opportunities`, 'nav.opportunities'], [`/${l}/news`, 'nav.insights'], [`/${l}/directory`, 'nav.explore'], [`/${l}/membership`, 'membership.nav'],
    ];
    for (const [href, key] of want) {
      const a = nav.locator(`a[href="${href}"]`);
      await expect(a, key).toHaveCount(1);
      if (label(l, key)) await expect(a).toHaveText(label(l, key));
    }
    await expect(links).toHaveCount(4);
    await expect(nav.locator('a[href$="/business-help"], a[href$="/catalogue"]')).toHaveCount(0);
    if (!mobile) {
      await expect(nav).toBeVisible();
      await expectNoHorizontalScroll(page);
    }
  }
});

test('E141 UI-006/007: an empty news search says so and offers a way back; the sign-up language control has a marker', async ({ page }) => {
  await page.goto('/en/news?q=zzzzqx');
  await expect(page.locator('main')).toContainText(msg('en', 'news2.noMatch'));
  await expect(page.locator('main')).not.toContainText(msg('en', 'news2.empty'));
  await page.getByRole('link', { name: msg('en', 'news2.noMatchClear'), exact: true }).click();
  await expect(page).toHaveURL(`${BASE_URL}/en/news`);
  await page.goto('/en/signup');
  await expect(page.locator('.signup-more > summary')).toHaveCSS('display', 'list-item');
});

/** True when the first row's action control lies inside the visible box of the table wrapper. */
const actionVisible = (page: Page) =>
  page.evaluate(() => {
    const wrap = document.querySelector('.dtable-wrap')!.getBoundingClientRect();
    const action = document.querySelector('.dtable tbody tr td:last-child :is(a, button)')!.getBoundingClientRect();
    return action.width > 0 && action.right <= wrap.right + 1 && action.left >= wrap.left - 1;
  });

test('E141 UI-003/004: the Tamil console keeps a short phone header and shows the row actions on tablets', async ({ page }) => {
  const tag = uniq('e141t').toLowerCase();
  const { orgId } = await publishedListing(tag);
  await sql(`insert into public.verification_claims (org_id, claim_type, status, submitted_at) values ($1, 'representative_authority', 'submitted', now() - interval '400 days')`, [orgId]);
  const post = (await sql<{ id: string }>(
    `insert into public.news_posts (slug, title, summary, body, category, language, status) values ($1, $2, 'A draft summary for testing', 'A draft body for testing', 'community', 'en', 'draft') returning id`,
    [tag, `${tag} a long draft article title for the table`],
  ))[0]!.id;
  const staff = await createUser('e141-staff');
  try {
    await addMitraMember(staff.id, 'admin_review');
    await loginUi(page, staff);
    await openAdminWithMfa(page);

    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/ta/admin/verification');
    const header = await page.locator('.ad-headrow').boundingBox();
    expect(header!.height).toBeLessThan(200);
    await expectNoHorizontalScroll(page);

    for (const [role, path] of [['admin_review', '/ta/admin/verification'], ['admin_content', '/ta/admin/news']] as const) {
      await addMitraMember(staff.id, role);
      for (const width of [768, 1024]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(path);
        await expect(page.locator('.dtable tbody tr').first()).toBeVisible();
        expect(await actionVisible(page), `${path} at ${width}`).toBe(true);
        await expectNoHorizontalScroll(page);
      }
    }
  } finally {
    await sql(`delete from public.memberships where user_id = $1`, [staff.id]);
    await sql(`delete from public.news_posts where id = $1`, [post]);
    await sql(`delete from public.verification_claims where org_id = $1`, [orgId]);
    await sql(`update public.business_listings set live_status = 'unpublished' where org_id = $1`, [orgId]);
  }
});
