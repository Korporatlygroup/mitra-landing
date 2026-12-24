import { createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createUser, sql, uniq } from './support/db';
import { msg } from './support/i18n';
import { waitForMail } from './support/mail';
import { axeClean } from './support/p5-buyer';
import { shot } from './support/qa-evidence';
import { loginUi } from './support/ui';

const WORKER = process.env.GOV_WORKER_SECRET ?? 'e2e-gov-worker-secret-0123456789abcdef';
const HOOK_KEY = Buffer.from('e2e-webhook-key-0123456789abcdef');

const post = (title: string, tags: string[]) =>
  sql(
    `insert into public.news_posts (title, summary, body, category, tags, status, publish_at) values ($1, 'Synthetic test news for the digest.', 'Synthetic test news body, not a real programme.', 'community', $2, 'published', now())`,
    [title, tags],
  );

test('a person subscribes, receives only followed topics once, and unsubscribes from the email', async ({ page, request }) => {
  const user = await createUser('subs');
  const followed = `Followed ${uniq('equipment')}`;
  const other = `Other ${uniq('fairs')}`;
  await loginUi(page, user);
  await page.goto('/en/news');
  // Email is off until the person turns it on.
  const email = page.getByRole('switch', { name: msg('en', 'news2.weeklySwitch') });
  await expect(email).not.toBeChecked();
  await email.click();
  await page.getByRole('button', { name: msg('en', 'news2.fortnightly') }).click();
  const equipment = page.getByRole('switch', { name: msg('en', 'news2.topicEquipment') });
  await equipment.click();
  await expect
    .poll(async () => (await sql(`select weekly_email, equipment, digest_frequency, email_consent_at is not null consented from public.news_prefs where user_id = $1`, [user.id]))[0])
    .toEqual({ weekly_email: true, equipment: true, digest_frequency: 'fortnightly', consented: true });
  // Only the equipment topic from here on, so the "other" post must not arrive.
  await sql(`update public.news_prefs set grants = false, training = false, deadlines = false, community = false where user_id = $1`, [user.id]);
  await axeClean(page);
  await page.getByRole('heading', { name: msg('en', 'news2.bulletin') }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(page, { role: 'business', journey: 'subscriptions', step: 'settings', title: 'Choose topics and how often', expected: 'Topics and frequency are saved', observed: 'Saved after consent', widths: [360, 1280] });

  await post(followed, ['equipment']);
  await post(other, ['trade_fairs']);
  await sql(`delete from private.email_usage`); // other tests share the daily email budget
  const run = async () => {
    const r = await request.post('/api/v1/jobs/gov', { headers: { authorization: `Bearer ${WORKER}` } });
    expect(r.status()).toBe(200);
  };
  await run();
  const mail = await waitForMail(user.email);
  expect(mail.text).toContain(followed);
  expect(mail.text).not.toContain(other);
  const link = mail.text.match(/https?:\/\/\S+\/api\/v1\/email\/unsubscribe\?\S+/)![0];

  // A second run inside the same period sends nothing more.
  await run();
  expect((await sql(`select count(*)::int n from public.news_digests where user_id = $1`, [user.id]))[0].n).toBe(1);

  // On screen, the post on a followed topic is labelled.
  await page.goto('/en/news');
  await expect(page.locator('article', { hasText: followed }).getByText(msg('en', 'news2.followed'))).toBeVisible();
  await expect(page.locator('article', { hasText: other }).getByText(msg('en', 'news2.followed'))).toHaveCount(0);

  // Opening the link changes nothing; pressing the button unsubscribes.
  const path = new URL(link).pathname + new URL(link).search;
  await page.goto(path);
  expect((await sql(`select weekly_email from public.news_prefs where user_id = $1`, [user.id]))[0].weekly_email).toBe(true);
  await shot(page, { role: 'business', journey: 'subscriptions', step: 'unsubscribe', title: 'Unsubscribe from the email', expected: 'A button asks for confirmation', observed: 'Nothing changes until pressed', widths: [360, 1280] });
  await page.getByRole('button', { name: 'Unsubscribe' }).click();
  await expect(page.getByText('You will not receive these emails any more')).toBeVisible();
  expect((await sql(`select weekly_email from public.news_prefs where user_id = $1`, [user.id]))[0].weekly_email).toBe(false);
});

test('a signed complaint report suppresses the address; an unsigned one is refused', async ({ request }) => {
  const user = await createUser('complaint');
  const body = JSON.stringify({ type: 'email.complained', data: { to: [user.email] } });
  const id = uniq('msg');
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = `v1,${createHmac('sha256', HOOK_KEY).update(`${id}.${ts}.${body}`).digest('base64')}`;
  const send = (sig: string) => request.post('/api/v1/webhooks/resend', { data: body, headers: { 'content-type': 'application/json', 'svix-id': id, 'svix-timestamp': ts, 'svix-signature': sig } });
  expect((await send('v1,AAAA')).status()).toBe(401);
  expect((await sql(`select count(*)::int n from public.email_suppressions where email = $1`, [user.email.toLowerCase()]))[0].n).toBe(0);
  expect((await send(signature)).status()).toBe(200);
  expect((await sql(`select reason from public.email_suppressions where email = $1`, [user.email.toLowerCase()]))[0]).toEqual({ reason: 'complained' });
});
