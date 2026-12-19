import { expect, test } from '@playwright/test';
import { createUser, serviceClient, sql, uniq } from './support/db';
import { msg } from './support/i18n';
import { actorGoto, call, createAdmin } from './support/p5-admin';
import { PNG_1X1, axeClean } from './support/p5-buyer';
import { shot } from './support/qa-evidence';
import { expectNoHorizontalScroll, loginUi } from './support/ui';

const t = (k: string) => msg('en', k);

test('an editor prepares an article, a publisher publishes it, and a visitor reads it', async ({ page }) => {
  const tag = uniq('hub');
  const title = `Preparing for equipment financing ${tag}`;
  const editor = await createAdmin('admin_editor', 'r109ed');
  await actorGoto(page, editor, '/en/admin/news/new');
  await page.getByLabel(t('news2.admin.fTitle')).fill(title);
  await page.getByLabel(t('news2.admin.fSummary')).fill('Synthetic test article. What to gather before asking a lender.');
  await page.getByLabel(t('news2.admin.fBody')).fill('Synthetic test text, not a real programme.\n\n## Papers to gather\n\n- Registration certificate\n- Bank statements');
  await page.getByLabel(t('news2.admin.fCategory')).selectOption('equipment');
  await page.getByLabel(t('news2.hubAdmin.cover')).setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG_1X1 });
  // A new cover picture must be described.
  await page.getByLabel(t('news2.hubAdmin.coverAlt')).fill('Sample cover for local testing');
  await page.getByLabel(t('news2.hubAdmin.keywords')).fill('Agriculture, Equipment');
  // An editor has no publish button.
  await expect(page.getByRole('button', { name: t('news2.admin.publish'), exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: t('news2.hubAdmin.sendForReview'), exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/news\/[0-9a-f-]{36}/);
  const [row] = await sql<{ id: string; slug: string; status: string; cover_path: string }>(`select id, slug, status, cover_path from public.news_posts where title = $1`, [title]);
  expect(row!.status).toBe('in_review');
  expect(row!.cover_path).toMatch(/-w.webp$/);

  // Not public until published.
  expect((await page.request.get(`/en/news/${row!.slug}`, { headers: { cookie: '' } })).status()).toBe(404);

  const publisher = await createAdmin('admin_content', 'r109pub');
  await page.context().clearCookies();
  await actorGoto(page, publisher, `/en/admin/news/${row!.id}`);
  await shot(page, { role: 'staff', journey: 'insights', step: 'review', title: 'Publisher reviews the article', expected: 'Publish is available to a publisher only', observed: 'Editor form with Publish', widths: [360, 1280] });
  await page.getByRole('button', { name: t('news2.admin.publish'), exact: true }).click();
  await expect(page.getByRole('heading', { name: t('news2.hubAdmin.kit') })).toBeVisible();
  await expect(page.getByText(`/en/news/${row!.slug}`).first()).toBeVisible();

  // A visitor with no account reads it, with sharing metadata and a way to register.
  await page.context().clearCookies();
  await page.goto('/en/news');
  await expect(page.getByRole('link', { name: title }).first()).toBeVisible();
  await shot(page, { role: 'visitor', journey: 'insights', step: 'hub', title: 'Business insights hub', expected: 'Public list with search and topics', observed: 'Article listed without signing in', widths: [360, 1280] });
  await page.getByRole('link', { name: title }).first().click();
  await expect(page).toHaveURL(new RegExp(`/en/news/${row!.slug}`));
  await expect(page.getByRole('heading', { name: 'Papers to gather' })).toBeVisible();
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', title);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', new RegExp(row!.cover_path));
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`/en/news/${row!.slug}$`));
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /^index/);
  expect(await page.locator('script[type="application/ld+json"]').textContent()).toContain('"@type":"Article"');
  await expect(page.locator('main').getByRole('link', { name: t('news2.hub.register') })).toHaveAttribute('href', '/en/signup');
  await expectNoHorizontalScroll(page);
  await axeClean(page);
  await shot(page, { role: 'visitor', journey: 'insights', step: 'article', title: 'Article page', expected: 'Readable article with sharing and next steps', observed: 'Cover, body, share and register actions', widths: [360, 1280] });

  // The old id address moves to the readable one; the sitemap lists the article once.
  await page.goto(`/en/news/${row!.id}`);
  await expect(page).toHaveURL(new RegExp(`/en/news/${row!.slug}`));
  const sitemap = await (await page.request.get('/sitemap.xml')).text();
  expect(sitemap.split(row!.slug)).toHaveLength(2);
  expect(await (await page.request.get('/robots.txt')).text()).toContain('Sitemap:');

  // Search, and the page in the other two languages.
  await page.goto(`/en/news?q=${tag}`);
  await expect(page.getByRole('link', { name: title }).first()).toBeVisible();
  for (const locale of ['ms', 'ta'] as const) {
    await page.goto(`/${locale}/news/${row!.slug}`);
    await expect(page.locator('main').getByRole('link', { name: msg(locale, 'news2.hub.register') })).toBeVisible();
    await expectNoHorizontalScroll(page);
  }
});

test('private pages stay out of search and the counter endpoint accepts only known events', async ({ page, request }) => {
  await page.goto('/en/login');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  const send = (data: unknown) => request.post('/api/v1/insights/event', { data: data as object, headers: { 'user-agent': 'Mozilla/5.0 test reader' } });
  expect((await send({ postId: 'nonsense', metric: 'view' })).status()).toBe(204);
  const [row] = await sql<{ id: string }>(`insert into public.news_posts (title, summary, body, category, status, publish_at) values ($1, 'Synthetic counter test article.', 'Synthetic test body.', 'news', 'published', now()) returning id`, [`Counter ${uniq('c')}`]);
  expect((await send({ postId: row!.id, metric: 'view', utm: 'facebook' })).status()).toBe(204);
  await expect.poll(async () => (await sql(`select source, total from public.content_stats where post_id = $1`, [row!.id]))[0]).toEqual({ source: 'facebook', total: 1 });
});

test('a correction to a programme record shows on the article that links it', async ({ page }) => {
  // Synthetic fixture, published and corrected through the real review step, in the local database only.
  const tag = uniq('g109').replace(/-/g, '');
  const admin = await createAdmin('admin_super', 'g109adm');
  await sql(`update public.gov_settings set enabled = true where key = 'publishing_enabled'`);
  const agency = (await sql<{ id: string }>(`insert into public.gov_agencies(code,name,domain) values ($1,$2,'fixture.example.test') returning id`, [`H9${tag.slice(-8).toUpperCase()}`, `Test Agency ${tag}`]))[0]!.id;
  const source = (await sql<{ id: string }>(
    `insert into public.gov_sources(agency_id,name,source_type,adapter,allowed_hosts,approved_urls,enabled,freshness_hours)
     values ($1,$2,'manual','manual','{fixture.example.test}','{}',false,720) returning id`,
    [agency, `Source ${tag}`],
  ))[0]!.id;
  const publish = async (name: string) => {
    const q = await serviceClient().rpc('gov_submit_candidate', { p_source: source, p_result: null, p_external_key: 'linked', p_candidate: { info_url: 'https://fixture.example.test/linked', application_status: 'open', extraction_status: 'complete', name, funding_type: 'grant' } });
    expect(q.error).toBeNull();
    const proposal = (await sql<{ id: string }>(`select id from public.gov_change_proposals where source_id = $1 and status = 'pending'`, [source]))[0]!.id;
    await call(admin.client, 'gov_decide_proposal', { p_proposal: proposal, p_decision: 'approve', p_reason: 'synthetic fixture for local test' });
  };
  try {
    await publish(`Linked Grant ${tag}`);
    const programme = (await sql<{ id: string }>(`select id from public.gov_programmes where source_id = $1`, [source]))[0]!.id;
    const post = (await sql<{ id: string; slug: string }>(`insert into public.news_posts (title, summary, body, category, status, publish_at) values ($1, 'Synthetic article linked to a programme.', 'Synthetic test body.', 'grants', 'published', now()) returning id, slug`, [`Linked ${tag}`]))[0]!;
    await sql(`insert into public.news_programmes (post_id, programme_id) values ($1, $2)`, [post.id, programme]);
    // Signed out: the article, and the way in; no programme detail.
    await page.goto(`/en/news/${post.slug}`);
    await expect(page.getByTestId('gov-gate')).toBeVisible();
    await expect(page.getByRole('heading', { name: `Linked Grant ${tag}` })).toHaveCount(0);
    await loginUi(page, await createUser('g109-reader'), 'en');
    await page.goto(`/en/news/${post.slug}`);
    await expect(page.getByRole('heading', { name: `Linked Grant ${tag}` })).toBeVisible();
    await publish(`Linked Grant corrected ${tag}`);
    await page.reload();
    await expect(page.getByRole('heading', { name: `Linked Grant corrected ${tag}` })).toBeVisible();
    await expect(page.getByText(`Linked Grant ${tag}`, { exact: true })).toHaveCount(0);
  } finally {
    await sql(`update public.gov_settings set enabled = false where key = 'publishing_enabled'`);
    await sql(`update public.gov_programmes set publication_state = 'archived' where source_id = $1`, [source]);
  }
});
