import { expect, test } from '@playwright/test';
import { createUser, sql, uniq } from './support/db';
import { BASE_URL, CRON_SECRET, MAILPIT_URL } from './support/env';
import { waitForMail } from './support/mail';
import { expectNoHorizontalScroll, loginUi } from './support/ui';
import { readFileSync } from 'node:fs';

// E164: twenty messages make one email an hour later, reading cancels it, and each person chooses their emails in Settings.
const SHOTS = process.env.MAIL_SHOTS;
const text = (l: string) => (JSON.parse(readFileSync(`messages/mail/${l}.json`, 'utf8')) as { emailPrefs: Record<string, string> & { messages: { title: string }; programmes: { title: string } } }).emailPrefs;
const job = async () => expect((await fetch(`${BASE_URL}/api/v1/jobs/notify`, { method: 'POST', headers: { authorization: `Bearer ${CRON_SECRET}` } })).status).toBe(200);
const tell = (user: string, kind: string, n: number) => sql(`insert into public.notifications (user_id, kind, entity_type, entity_id) select $1, $2, 'enquiry', gen_random_uuid()::text from generate_series(1, $3)`, [user, kind, n]);
const age = (user: string, minutes: number) => sql(`update private.notification_email_queue q set created_at = now() - make_interval(mins => $2) from public.notifications n where n.id = q.notification_id and n.user_id = $1 and q.status = 'pending'`, [user, minutes]);
const mails = async (to: string) => ((await (await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}&limit=50`)).json()) as { messages: { Subject: string }[] }).messages.filter((m) => /waiting for you/.test(m.Subject));

test('twenty messages, one email; reading cancels; the email leads to the settings', async ({ page }, info) => {
  const user = await createUser('sum');
  const email = `${uniq('sum')}@inok-check.my`; // reserved test domains are never mailed; this one only reaches the local catcher
  await sql(`update auth.users set email = $2 where id = $1`, [user.id, email]);
  // Other tests share the daily budget; this one starts a fresh day.
  await sql(`delete from private.email_usage`);

  await tell(user.id, 'enquiry.message', 20);
  await tell(user.id, 'post.liked', 5);
  await job();
  expect(await mails(email)).toHaveLength(0);
  await age(user.id, 61);
  await job();
  const mail = await waitForMail(email, { match: /20 unread messages/ });
  expect(mail.subject).toBe('INOK: 20 things are waiting for you');
  await job();
  await tell(user.id, 'quote.sent', 3);
  await age(user.id, 90);
  await job();
  expect(await mails(email)).toHaveLength(1);
  if (SHOTS) {
    const m = await page.context().newPage();
    await m.setContent(mail.html);
    await m.screenshot({ path: `${SHOTS}/email-${info.project.name}.png`, fullPage: true });
    await m.close();
  }

  // Everything is still in the app at once.
  await loginUi(page, { ...user, email });
  await page.goto('/en/notifications');
  await expect(page.locator('.nrow').first()).toBeVisible();

  // Read within the hour: no email, even a day later.
  await sql(`update private.activity_summaries set sent_at = now() - interval '25 hours' where user_id = $1`, [user.id]);
  await sql(`update public.notifications set read_at = now() where user_id = $1`, [user.id]);
  await job();
  expect(await mails(email)).toHaveLength(1);

  // Settings: choose, save, and it is still so after a reload.
  await page.goto('/en/account?section=notifications');
  await page.getByRole('switch', { name: text('en').messages.title }).click();
  await page.getByRole('switch', { name: text('en').programmes.title }).click();
  await page.locator('#email-frequency').selectOption('weekly');
  await page.locator('#email-preferences').getByRole('button').click();
  await expect(page.getByText(text('en').saved!)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('switch', { name: text('en').messages.title })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: text('en').programmes.title })).toBeChecked();
  await expect(page.locator('#email-frequency')).toHaveValue('weekly');
  for (const l of ['en', 'ms', 'ta', 'zh-Hans']) {
    await page.goto(`/${l}/account?section=notifications`);
    await expect(page.getByText(text(l).intro!)).toBeVisible();
    await expectNoHorizontalScroll(page);
    if (SHOTS) await page.locator('#email-preferences').screenshot({ path: `${SHOTS}/settings-${l}-${info.project.name}.png` });
  }

  // The link in the email asks first, then stops summaries only.
  const link = mail.text.match(/https?:\/\/\S+\/api\/v1\/email\/unsubscribe\?\S+/)![0];
  await page.goto(new URL(link).pathname + new URL(link).search);
  await page.getByRole('button', { name: 'Unsubscribe' }).click();
  await expect(page.getByText('You will not receive activity summaries any more')).toBeVisible();
  expect((await sql(`select transactional, messages from public.email_preferences where user_id = $1`, [user.id]))[0]).toEqual({ transactional: false, messages: false });
});
