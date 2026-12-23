import { expect, test, type Page } from '@playwright/test';
import { createOrgAs, createUser, serviceClient, sql, uniq, type TestUser } from './support/db';
import { CRON_SECRET } from './support/env';
import { demoPng } from './support/demo-seed';
import { msg } from './support/i18n';
import { actorGoto, call, createAdmin } from './support/p5-admin';
import { axeClean, makeReviewer } from './support/p5-buyer';
import { shot } from './support/qa-evidence';
import { expectNoHorizontalScroll, loginUi } from './support/ui';

const t = (k: string, v: Record<string, string> = {}) => msg('en', k, v);
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
// Padded past 1 MB: ordinary pages refuse a body that size, the article editor must accept it.
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n%'), Buffer.alloc(1_600_000, 'a'), Buffer.from('\ntrailer\n%%EOF\n')]);
const picture = (n: number) => ({ name: `picture-${n}.png`, mimeType: 'image/png', buffer: demoPng(n) });
const capture = (page: Page, step: string, title: string, role = 'visitor') =>
  shot(page, { role, journey: 'insights-v2', step, title, expected: title, observed: title, widths: [360, 1280], full: true });

async function article(fields: { title: string; category: string; body?: string; summary?: string }) {
  const [row] = await sql<{ id: string; slug: string }>(
    `insert into public.news_posts (title, summary, body, category, status, publish_at) values ($1, $2, $3, $4, 'published', now()) returning id, slug`,
    [fields.title, fields.summary ?? 'Sample article for local testing only.', fields.body ?? 'Sample text for local testing. Not a real programme or event.', fields.category],
  );
  return row!;
}

test('an editor builds an event article with pictures, video and a document, and every public control works', async ({ page, request }) => {
  test.setTimeout(240_000);
  const tag = uniq('v2');
  const title = `Sample packaging and food trade fair ${tag}`;
  const editor = await createAdmin('admin_editor', 'r110ed');
  await actorGoto(page, editor, '/en/admin/news/new');
  await page.getByLabel(t('news2.admin.fTitle')).fill(title);
  await page.getByLabel(t('news2.admin.fSummary')).fill('Sample event for local testing. Meet buyers and see packaging suppliers.');
  await page.getByLabel(t('news2.admin.fBody')).fill('Sample text, not a real event.\n\n## What to bring\n\n- Product samples\n- A price list\n\n[image:1]\n\nPlan your visit early.');
  await page.getByLabel(t('news2.admin.fCategory')).selectOption('trade_fairs');
  await page.getByLabel(t('news2.hubAdmin.cover')).setInputFiles(picture(1));
  await expect(page.getByTestId('np-cover-preview')).toBeVisible();
  await page.getByLabel(t('news2.hubAdmin.zoom')).fill('1.5');
  await page.getByLabel(t('news2.hubAdmin.coverAlt')).fill('Stalls at a sample trade fair');
  await page.getByLabel(t('news2.hubAdmin.coverCredit')).fill('INOK sample artwork');
  await page.getByLabel(t('news2.hubAdmin.video')).fill('https://youtu.be/aaaaaaaaaaa');
  await page.getByText(t('news2.hubAdmin.eventTitle'), { exact: true }).click();
  await page.getByLabel(t('news2.hubAdmin.eventStart')).fill(day(2));
  await page.getByLabel(t('news2.hubAdmin.eventEnd')).fill(day(3));
  await page.getByLabel(t('news2.hubAdmin.venue')).fill('Sample Hall, Kuala Lumpur');
  await page.getByLabel(t('news2.hubAdmin.fee')).fill('Free for visitors (sample)');
  await page.getByLabel(t('news2.hubAdmin.eventUrl')).fill('https://fixture.example.test/register');
  await capture(page, '00-editor-new', 'New article with cover crop and event details', 'staff');
  await page.getByRole('button', { name: t('news2.hubAdmin.sendForReview'), exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/news\/[0-9a-f-]{36}/);
  const [row] = await sql<{ id: string; slug: string; cover_path: string; video_id: string }>(`select id, slug, cover_path, video_id from public.news_posts where title = $1`, [title]);
  expect(row!.cover_path).toMatch(/-w\.webp$/);
  expect(row!.video_id).toBe('aaaaaaaaaaa');

  // A picture and a PDF, added to the saved article.
  await page.getByText(t('news2.hubAdmin.addImage'), { exact: true }).click();
  await page.getByLabel(t('news2.hubAdmin.imageFile')).setInputFiles(picture(2));
  await page.getByLabel(t('news2.hubAdmin.alt')).fill('A packaging stall');
  await page.getByLabel(t('news2.hubAdmin.caption'), { exact: true }).fill('Sample stall');
  await page.getByRole('button', { name: t('news2.hubAdmin.upload'), exact: true }).first().click();
  await expect(page.locator('[data-media="image"]')).toHaveCount(1);
  await page.getByText(t('news2.hubAdmin.addDocument'), { exact: true }).click();
  await page.getByLabel(t('news2.hubAdmin.docFile')).setInputFiles({ name: 'checklist.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.getByLabel(t('news2.hubAdmin.docLabel')).fill('Visitor checklist');
  await page.getByRole('button', { name: t('news2.hubAdmin.upload'), exact: true }).last().click();
  await expect(page.locator('[data-media="document"]')).toHaveCount(1);
  await capture(page, '01-editor', 'Editor with cover crop, event details, pictures and documents', 'staff');

  await page.getByRole('link', { name: t('news2.admin.preview'), exact: true }).click();
  await expect(page.getByRole('heading', { name: t('news2.hub.glance') })).toBeVisible();
  await expect(page.getByRole('img', { name: 'A packaging stall' })).toBeVisible();
  await capture(page, '02-preview', 'Preview matches the public layout', 'staff');

  const publisher = await createAdmin('admin_content', 'r110pub');
  await page.context().clearCookies();
  await actorGoto(page, publisher, `/en/admin/news/${row!.id}`);
  await page.getByRole('button', { name: t('news2.admin.publish'), exact: true }).click();
  await expect(page.getByRole('heading', { name: t('news2.hubAdmin.kit') })).toBeVisible();

  // The visitor.
  await page.context().clearCookies();
  await page.goto('/en/news?topic=trade_fairs');
  await expect(page.getByRole('link', { name: title }).first()).toBeVisible();
  await page.goto('/en/news?topic=calendar');
  await expect(page.getByRole('link', { name: new RegExp(tag) })).toBeVisible();
  await capture(page, '03-calendar', 'Calendar of events and closing dates');
  await page.getByRole('link', { name: new RegExp(tag) }).click();

  await expect(page.getByRole('heading', { name: t('news2.hub.glance') })).toBeVisible();
  await expect(page.getByText('Sample Hall, Kuala Lumpur')).toBeVisible();
  await expect(page.getByRole('link', { name: t('news2.hub.eventRegister') })).toHaveAttribute('href', 'https://fixture.example.test/register');
  await expect(page.getByRole('img', { name: 'Stalls at a sample trade fair' })).toHaveAttribute('srcset', /-s\.webp 640w/);
  // Trade fairs is a gated category: a signed-out visitor gets the preview (cover, facts, first text) and the sign-in prompt,
  // and nothing else of the article: no later text, inline or gallery pictures, video, or documents.
  await expect(page.getByTestId('gov-gate')).toBeVisible();
  await expect(page.getByRole('heading', { name: t('gov.gate.readMoreTitle') })).toBeVisible();
  await expect(page.getByTestId('gov-gate').getByRole('link', { name: t('gov.gate.signIn') })).toHaveAttribute('href', /\/en\/login\?next=/);
  await expect(page.getByText('Sample text, not a real event.')).toBeVisible();
  await expect(page.getByText('Plan your visit early.')).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'A packaging stall' })).toHaveCount(0);
  await expect(page.locator('[data-media]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: new RegExp(t('news2.hub.playVideo')) })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Visitor checklist/ })).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
  // The raw page the server sends carries none of it either (not merely hidden by the browser).
  const anonHtml = await (await request.get(`/en/news/${row!.slug}`)).text();
  for (const hidden of ['A packaging stall', 'Plan your visit early.', 'Visitor checklist', 'aaaaaaaaaaa']) expect(anonHtml).not.toContain(hidden);
  await capture(page, '04-event-article', 'Event article (signed out: preview and sign-in prompt)');
  await expectNoHorizontalScroll(page);
  await axeClean(page);

  const ics = await request.get(`/api/v1/insights/calendar/${row!.slug}`);
  expect(ics.status()).toBe(200);
  expect(await ics.text()).toContain(`DTSTART;VALUE=DATE:${day(2).replace(/-/g, '')}`);
  await expect(page.getByRole('link', { name: t('news2.hub.addCalendar') })).toHaveAttribute('href', `/api/v1/insights/calendar/${row!.slug}`);
  for (const [name, host] of [['LinkedIn', 'linkedin.com'], ['Facebook', 'facebook.com'], ['WhatsApp', 'wa.me']] as const) {
    await expect(page.getByRole('link', { name, exact: true })).toHaveAttribute('href', new RegExp(`${host}.*${row!.slug}`));
  }
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: t('news2.hub.copyLink') }).click();
  await expect(page.getByRole('button', { name: t('news2.hub.copied') })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`/en/news/${row!.slug}`);
  await expect(page.getByRole('link', { name: t('news2.hub.remindSignIn') })).toHaveAttribute('href', /\/en\/login\?next=/);
  await expect(page.getByRole('link', { name: t('news2.hub.signInToReport') })).toHaveAttribute('href', /\/en\/login\?next=/);
  for (const locale of ['ms', 'ta'] as const) {
    await page.goto(`/${locale}/news/${row!.slug}`);
    await expect(page.getByRole('heading', { name: msg(locale, 'news2.hub.glance') })).toBeVisible();
    await expectNoHorizontalScroll(page);
  }

  // A signed-in reader: save, remind, answer, follow, report.
  const reader: TestUser = await createUser('r110-reader');
  await createOrgAs(reader, 'business', `Sample Reader ${tag}`);
  await loginUi(page, reader, 'en', `/en/news/${row!.slug}`);
  await page.goto(`/en/news/${row!.slug}`);
  // Signed in, the whole article opens: the sign-in prompt is gone and every picture, the video and the document are there.
  await expect(page.getByTestId('gov-gate')).toHaveCount(0);
  await expect(page.getByText('Plan your visit early.')).toBeVisible();
  await expect(page.getByRole('img', { name: 'A packaging stall' })).toBeVisible();
  // No third-party frame until the reader asks for it.
  await expect(page.locator('iframe')).toHaveCount(0);
  await capture(page, '04b-event-article-signed-in', 'Event article (signed in: full article)', 'owner');
  await page.getByRole('button', { name: new RegExp(t('news2.hub.playVideo')) }).click();
  await expect(page.locator('iframe')).toHaveAttribute('src', /^https:\/\/www\.youtube-nocookie\.com\/embed\/aaaaaaaaaaa/);
  const doc = await page.request.get((await page.getByRole('link', { name: /Visitor checklist/ }).getAttribute('href'))!);
  expect(doc.status()).toBe(200);
  expect(doc.headers()['content-type']).toContain('application/pdf');
  await page.getByRole('button', { name: t('news2.save'), exact: true }).click();
  await expect(page.getByRole('button', { name: t('news2.unsave'), exact: true })).toBeVisible();
  await page.getByRole('button', { name: t('news2.hub.remind'), exact: true }).click();
  await expect(page.getByRole('button', { name: t('news2.hub.reminding') })).toBeVisible();
  await page.getByRole('button', { name: t('news2.hub.useful'), exact: true }).click();
  await expect(page.getByText(t('news2.hub.feedbackThanks'))).toBeVisible();
  await page.getByText(t('news2.hub.report'), { exact: true }).click();
  await page.getByLabel(t('news2.hub.reportDetail')).fill('The venue has changed (sample report).');
  await page.getByRole('button', { name: t('news2.hub.reportSend') }).click();
  await expect(page.getByText(t('news2.hub.reportDone'))).toBeVisible();
  await capture(page, '05-reader-actions', 'Signed-in reader actions', 'owner');

  await page.goto('/en/news?topic=saved');
  await expect(page.getByRole('link', { name: title }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: t('news2.hub.yourReminders') })).toBeVisible();
  await page.goto('/en/news?topic=trade_fairs');
  await page.getByRole('button', { name: t('news2.hub.follow') }).click();
  await expect(page.getByRole('button', { name: t('news2.hub.following') })).toBeVisible();
  await expect(page.getByRole('switch', { name: t('news2.topicTradeFairs') })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: t('news2.hub.following') }).click();
  await expect(page.getByRole('button', { name: t('news2.hub.follow') })).toBeVisible();

  // The reminder becomes an in-app notice when the job runs.
  const job = await request.post('/api/v1/jobs/notify', { headers: { authorization: `Bearer ${CRON_SECRET}` } });
  expect(job.status()).toBe(200);
  const [note] = await sql<{ n: number }>(`select count(*)::int n from public.notifications where user_id = $1 and kind = 'news_reminder'`, [reader.id]);
  expect(note!.n).toBe(1);
  await page.goto('/en/notifications');
  await expect(page.getByRole('link', { name: new RegExp(t('notifications.kinds.news_reminder')) }).or(page.getByText(t('notifications.kinds.news_reminder'))).first()).toBeVisible();

  // "Not relevant" takes it out of this reader's recommendations only.
  await page.goto(`/en/news/${row!.slug}`);
  await page.getByRole('button', { name: t('news2.hub.notRelevant'), exact: true }).click();
  await expect(page.getByText(t('news2.hub.feedbackHidden'))).toBeVisible();
  // Something else in the followed topic, so the personalised view has a story of its own to show.
  await article({ title: `Sample second trade fair note ${tag}`, category: 'trade_fairs' });
  // Following the topic makes the personalised view available; the reminder list may still name the article, the recommendations may not.
  await page.goto('/en/news?topic=trade_fairs');
  await page.getByRole('button', { name: t('news2.hub.follow') }).click();
  await expect(page.getByRole('button', { name: t('news2.hub.following') })).toBeVisible();
  await page.goto('/en/news?topic=for-you');
  await expect(page.getByRole('heading', { name: t('news2.hub.forYou') })).toBeVisible();
  await expect(page.locator('article').getByRole('link', { name: title })).toHaveCount(0);
  await page.goto('/en/news?topic=trade_fairs');
  await expect(page.getByRole('link', { name: title }).first()).toBeVisible();

  // The editor sees the report and closes it.
  await page.context().clearCookies();
  await actorGoto(page, publisher, `/en/admin/news/${row!.id}`);
  await expect(page.getByText('The venue has changed (sample report).')).toBeVisible();
  await page.getByRole('button', { name: t('news2.hubAdmin.resolve') }).click();
  await expect(page.getByText(t('news2.hubAdmin.noReports'))).toBeVisible();
  await page.getByRole('button', { name: new RegExp(`^${t('news2.hubAdmin.remove')}: Visitor checklist`) }).click();
  await expect(page.locator('[data-media="document"]')).toHaveCount(0);
});

test('each kind of article has its own layout, and programme records drive the funding one', async ({ page }) => {
  test.setTimeout(240_000);
  const tag = uniq('tpl').replace(/-/g, '');
  const admin = await createAdmin('admin_super', 'r110super');
  await sql(`update public.gov_settings set enabled = true where key = 'publishing_enabled'`);
  const agency = (await sql<{ id: string }>(`insert into public.gov_agencies(code,name,domain) values ($1,'Sample Agency (local test)','fixture.example.test') returning id`, [`T${tag.slice(-9).toUpperCase()}`]))[0]!.id;
  const source = (await sql<{ id: string }>(
    `insert into public.gov_sources(agency_id,name,source_type,adapter,allowed_hosts,approved_urls,enabled,freshness_hours) values ($1,$2,'manual','manual','{fixture.example.test}','{}',false,720) returning id`,
    [agency, `Source ${tag}`],
  ))[0]!.id;
  try {
    const q = await serviceClient().rpc('gov_submit_candidate', {
      p_source: source, p_result: null, p_external_key: 'docs',
      p_candidate: {
        info_url: 'https://fixture.example.test/docs', application_url: 'https://fixture.example.test/apply', application_channel: 'online', application_status: 'open', extraction_status: 'complete',
        name: `Sample Equipment Scheme ${tag}`, funding_type: 'grant', amount_max: '20000', currency: 'MYR', closes_on: day(40),
        documents: ['Business registration certificate', 'Six months of bank statements'], terms: [{ label: 'Who', text: 'Sample condition for local testing.' }],
      },
    });
    expect(q.error).toBeNull();
    const proposal = (await sql<{ id: string }>(`select id from public.gov_change_proposals where source_id = $1 and status = 'pending'`, [source]))[0]!.id;
    await call(admin.client, 'gov_decide_proposal', { p_proposal: proposal, p_decision: 'approve', p_reason: 'synthetic fixture for local test' });
    await sql(`update public.gov_programmes set last_checked_at = now() where source_id = $1`, [source]);
    const programme = (await sql<{ id: string }>(`select id from public.gov_programmes where source_id = $1`, [source]))[0]!.id;

    const funding = await article({ title: `Sample: equipment funding explained ${tag}`, category: 'grants' });
    await sql(`insert into public.news_programmes (post_id, programme_id) values ($1, $2)`, [funding.id, programme]);
    // Programme detail is for members: a visitor gets the article without it.
    await page.goto(`/en/news/${funding.slug}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(tag);
    await expect(page.getByRole('heading', { name: t('news2.hub.documents') })).toHaveCount(0);
    await expect(page.getByText('Sample condition for local testing.')).toHaveCount(0);

    // Signed in, the programme detail appears, and ticks and "save programme" follow the account.
    const reader = await createUser('r110-fund');
    await loginUi(page, reader, 'en', `/en/news/${funding.slug}`);
    await page.goto(`/en/news/${funding.slug}`);
    await expect(page.getByRole('heading', { name: t('news2.hub.documents') })).toBeVisible();
    await expect(page.getByText('Sample condition for local testing.')).toBeVisible();
    await capture(page, '06-funding-article', 'Funding article with programme record and checklist');
    await page.getByRole('checkbox', { name: 'Six months of bank statements' }).check();
    await expect.poll(async () => (await sql<{ c: number[] }>(`select checked c from public.news_marks where user_id = $1 and post_id = $2`, [reader.id, funding.id]))[0]?.c).toEqual([1]);
    await page.getByRole('button', { name: new RegExp(t('gov.card.save')) }).first().click();
    await expect(page.getByRole('button', { name: new RegExp(t('gov.card.remove')) }).first()).toBeVisible();
    await page.context().clearCookies();

    const guide = await article({ title: `Sample guide: pricing your product ${tag}`, category: 'guides', body: 'Sample guide.\n\n## Know your costs\n\nList every cost.\n\n## Compare the market\n\nLook at similar products.' });
    // Guides are a gated category: signed out, the reader gets the preview and the sign-in prompt, with no contents list and none of the later sections.
    await page.goto(`/en/news/${guide.slug}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(tag);
    await expect(page.getByTestId('gov-gate')).toBeVisible();
    await expect(page.getByRole('navigation', { name: t('news2.hub.contents') })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Compare the market' })).toHaveCount(0);
    await expect(page.getByText('Look at similar products.')).toHaveCount(0);
    const anonGuide = await (await page.request.get(`/en/news/${guide.slug}`)).text();
    expect(anonGuide).not.toContain('Compare the market');
    await capture(page, '07a-guide-article-signed-out', 'Guide, signed out: preview and sign-in prompt');
    // Signed in, the full guide opens with its contents list.
    await loginUi(page, reader, 'en', `/en/news/${guide.slug}`);
    await page.goto(`/en/news/${guide.slug}`);
    await expect(page.getByTestId('gov-gate')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: t('news2.hub.contents') }).getByRole('link', { name: 'Compare the market' })).toBeVisible();
    await expect(page.getByRole('heading', { name: t('news2.hub.documents') })).toHaveCount(0);
    await capture(page, '07-guide-article', 'Guide with contents list');
    await page.context().clearCookies();

    for (const [category, step, name] of [['news', '08-news-article', 'Industry news'], ['policy', '09-announcement-article', 'Government announcement'], ['training', '10-training-article', 'Training and workshops']] as const) {
      const row = await article({ title: `Sample ${name.toLowerCase()} ${tag}`, category });
      if (category === 'policy') await sql(`update public.news_posts set publisher = 'Sample Ministry (local test)', source_url = 'https://fixture.example.test/notice', source_published_on = current_date where id = $1`, [row.id]);
      if (category === 'training') await sql(`update public.news_posts set event_starts_on = current_date + 9, event_venue = 'Sample Centre, Ipoh', event_organiser = 'Sample Academy', event_fee = 'RM0 (sample)' where id = $1`, [row.id]);
      await page.goto(`/en/news/${row.slug}`);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(tag);
      await capture(page, step, name);
    }

    // A featured business, from its real directory listing.
    const reviewer = await makeReviewer();
    const owner = await createUser('r110-biz');
    const name = `Sample Spice Kitchen ${tag}`;
    const orgId = await createOrgAs(owner, 'business', name);
    const asUser = (id: string, body: string, aal = 'aal1') =>
      sql(`do $do$ begin perform set_config('request.jwt.claims', json_build_object('sub', '${id}', 'role', 'authenticated', 'aal', '${aal}')::text, true); set local role authenticated; ${body} end $do$`);
    const profile = { business_name: name, category_slug: 'food-beverage', registration_status: 'registered', ssm_number: '202600000001', business_type: 'sdn_bhd', state: 'Perak', district: 'Ipoh', address_line: '1 Jalan Sample', postcode: '30000', contact_phone: '+60 3 0000 0000', contact_email: 'sample@example.test', description: 'Sample business for local testing: spice blends made in small batches.' };
    const draft = { headline: 'Spice blends in small batches', description: profile.description, services: [{ name: 'Catering spice blends', category_slug: 'food-beverage', nationwide: true, areas: ['Perak'] }], portfolio: [], show_phone: false };
    await asUser(owner.id, `perform public.save_business_profile('${orgId}', $j$${JSON.stringify(profile)}$j$::jsonb); perform public.save_listing_draft('${orgId}', $j$${JSON.stringify(draft)}$j$::jsonb, 0); perform public.submit_listing('${orgId}', 1);`);
    await asUser(reviewer.user.id, `perform public.review_listing('${orgId}', 'approve', null, 1);`, 'aal2');
    const slug = (await sql<{ slug: string }>(`select slug from public.business_listings where org_id = $1`, [orgId]))[0]!.slug;
    const story = await article({ title: `Sample business story: ${name}`, category: 'guides' });
    await sql(`update public.news_posts set category = 'stories', business_slug = $2, consent_confirmed = true where id = $1`, [story.id, slug]);
    await page.goto(`/en/news/${story.slug}`);
    await expect(page.getByRole('heading', { name: t('news2.hub.aboutBusiness', { name }) })).toBeVisible();
    await expect(page.getByRole('link', { name: t('news2.hub.businessEnquire') })).toHaveAttribute('href', `/en/directory/${slug}`);
    await expect(page.getByText('Catering spice blends')).toBeVisible();
    await capture(page, '11-featured-business', 'Featured business with enquiry button');

    // A passed closing date is labelled and offers no reminder.
    const old = await article({ title: `Sample closed call ${tag}`, category: 'grants' });
    await sql(`update public.news_posts set deadline_on = current_date - 3 where id = $1`, [old.id]);
    await page.goto(`/en/news/${old.slug}`);
    await expect(page.getByRole('status').first()).toContainText(t('news2.hub.expired', { date: '' }).slice(0, 12));
    await expect(page.getByRole('link', { name: t('news2.hub.addCalendar') })).toHaveCount(0);

    await page.goto('/en/news');
    await capture(page, '12-hub', 'Business insights hub');
    await expectNoHorizontalScroll(page);
    await axeClean(page);
    await page.setViewportSize({ width: 320, height: 700 });
    await expectNoHorizontalScroll(page);
    await page.goto(`/en/news/${funding.slug}`);
    await expectNoHorizontalScroll(page);
  } finally {
    await sql(`update public.gov_settings set enabled = false where key = 'publishing_enabled'`);
    await sql(`update public.gov_programmes set publication_state = 'archived' where source_id = $1`, [source]);
  }
});
