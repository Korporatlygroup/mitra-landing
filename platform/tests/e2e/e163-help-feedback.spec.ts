import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { createReviewer, reviewerGoto, smallPdf } from './support/biz';
import { EICAR, scanner } from './support/clamd-stub';
import { createUser, sql, uniq } from './support/db';
import { BASE_URL } from './support/env';
import { msg } from './support/i18n';
import { waitForMail } from './support/mail';
import { expectNoHorizontalScroll, loginUi } from './support/ui';

// E163: Help & Feedback as a person uses it: report with files, both emails, support answers, notification, resolve, reopen, and nobody else can read it.
const SHOTS = process.env.SUPPORT_SHOTS; // evidence run: screenshots and recordings
const CRON = process.env.E2E_CRON_SECRET ?? 'e2e-cron-secret-0123456789abcdef';
const INBOX = 'support-inbox@example.test';
// The shared helper has no Chinese files, so Chinese wording comes from this feature's own file.
const zh = JSON.parse(readFileSync('messages/support/zh-Hans.json', 'utf8')) as Record<string, unknown>;
const t = (k: string, l: 'en' | 'ms' | 'ta' | 'zh-Hans' = 'en') => (l === 'zh-Hans' ? String(k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], zh)) : msg(l, k));
const job = (name: 'notify' | 'rescan') => fetch(`${BASE_URL}/api/v1/jobs/${name}`, { method: 'POST', headers: { authorization: `Bearer ${CRON}` } });
/** The job sends ten emails at a time; older tests may have left some waiting. */
const sendMail = async () => {
  for (let i = 0; i < 3; i++) expect((await job('notify')).status).toBe(200);
};

async function person(browser: Browser, like: Page, name: string, project: string) {
  const viewport = like.viewportSize()!;
  const mobile = viewport.width < 500;
  const ctx = await browser.newContext({ baseURL: BASE_URL, viewport, isMobile: mobile, hasTouch: mobile, ...(SHOTS ? { recordVideo: { dir: `${SHOTS}/video/${name}-${project}`, size: viewport } } : {}) });
  return ctx.newPage();
}

test('E163 a report with files, both emails, a reply, resolve and reopen', async ({ page: like, browser }, info) => {
  test.setTimeout(300_000);
  const project = info.project.name;
  const tag = uniq('hf').slice(-6);
  await scanner.up();
  // A made-up test address (.test) is never mailed, so this one looks real. Mail stays in the local test inbox.
  const reporter = await createUser('e163u', { name: 'Devi Raman', email: `${uniq('e163u')}@inok-e2e.my` });
  const stranger = await createUser('e163x');
  const agent = await createReviewer('admin_support', 'e163s');
  const user = await person(browser, like, 'user', project);
  const shot = async (p: Page, name: string, full = true) => {
    await expectNoHorizontalScroll(p);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}-${project}.png`, fullPage: full });
  };

  // The centre is open to everyone; sending needs a sign-in.
  await user.goto('/en/support');
  await expect(user.getByRole('heading', { level: 1, name: t('support.title') })).toBeVisible();
  await expect(user.locator('main').getByRole('link', { name: t('support.standards') })).toHaveAttribute('href', /\/complaints$/);
  await user.goto('/en/support/new');
  await expect(user).toHaveURL(/\/login/);

  await loginUi(user, reporter, 'en');
  await user.goto('/en/marketplace');
  await user.goto('/en/support');
  await shot(user, '01-centre');
  const picture = await user.screenshot();
  await user.getByTestId('support-problem').click();
  await expect(user.getByTestId('support-form')).toBeVisible();
  await user.getByLabel(t('support.form.area')).selectOption('marketplace');
  await user.getByLabel(t('support.form.subject')).fill(`Product photos do not open ${tag}`);
  await user.getByLabel(t('support.form.description.problem')).fill('When I tap a product photo in Marketplace, nothing happens. It worked yesterday.');
  await user.getByLabel(t('support.form.steps')).fill('1. Open Marketplace\n2. Tap any product\n3. Tap the photo');

  // On the live site the scan runs just after the upload, not during it: the scanner is off while files go up.
  await scanner.down();
  // phones also get the camera
  await expect(user.getByRole('button', { name: t('support.files.camera') })).toBeVisible({ visible: like.viewportSize()!.width < 500 });
  // files: a screenshot, a screen recording, a document, a pasted picture; a program is refused at once
  const items = user.getByTestId('support-item');
  await user.getByTestId('support-media').setInputFiles({ name: 'my screenshot.png', mimeType: 'image/png', buffer: picture });
  const video = process.env.SUPPORT_VIDEO ? readFileSync(process.env.SUPPORT_VIDEO) : Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(4000, 1)]);
  await user.getByTestId('support-media').setInputFiles({ name: 'screen recording.webm', mimeType: 'video/webm', buffer: video });
  await user.getByTestId('support-document').setInputFiles(smallPdf());
  await user.evaluate((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], 'pasted.png', { type: 'image/png' }));
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, picture.toString('base64'));
  await expect(items).toHaveCount(4);
  await user.getByTestId('support-document').setInputFiles({ name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ program') });
  await expect(user.getByTestId('support-file-error')).toContainText('setup.exe');
  // a program renamed to a PDF gets past the browser and is refused by the server
  await user.getByTestId('support-document').setInputFiles({ name: 'renamed.pdf', mimeType: 'application/pdf', buffer: Buffer.from('MZ program') });
  await expect(items.filter({ hasText: 'renamed.pdf' })).toHaveAttribute('data-phase', 'error');
  await shot(user, '02-rejected-file');
  await user.getByRole('button', { name: t('support.files.remove').replace('{name}', 'renamed.pdf') }).click();
  await expect(items).toHaveCount(4);
  for (let i = 0; i < 4; i++) await expect(items.nth(i)).toHaveAttribute('data-phase', 'done', { timeout: 30_000 });

  // technical details only after a tick, and shown in full first
  await expect(user.getByTestId('support-diagnostics')).toHaveCount(0);
  await user.getByLabel(t('support.form.diag')).check();
  await expect(user.getByTestId('support-diagnostics')).toContainText('/marketplace');
  await shot(user, '03-form');
  await user.getByTestId('support-send').click();
  await expect(user.getByTestId('support-sent')).toBeVisible({ timeout: 30_000 });
  const id = new URL(user.url()).pathname.split('/').pop()!;
  const [row] = await sql<{ ref: string }>(`select ref from public.support_tickets where id = $1`, [id]);
  const ref = row!.ref;
  await expect(user.getByTestId('support-sent')).toContainText(ref);

  // both emails
  await sendMail();
  const tech = await waitForMail(INBOX, { match: new RegExp(ref) });
  expect(tech.subject).toContain(ref);
  expect(tech.text).toContain(`/en/admin/support/${id}`);
  const confirm = await waitForMail(reporter.email, { match: new RegExp(ref) });
  expect(confirm.text).toContain(`/en/support/tickets/${id}`);
  if (SHOTS) {
    for (const [name, mail] of [['tech', tech], ['confirmation', confirm]] as const) {
      const p = await (await browser.newContext({ viewport: like.viewportSize()! })).newPage();
      await p.setContent(mail.html);
      await p.screenshot({ path: `${SHOTS}/email-${name}-${project}.png`, fullPage: true });
      await p.context().close();
    }
  }

  // nothing opens before the scan, not even for support
  const admin = await person(browser, like, 'admin', project);
  await reviewerGoto(admin, agent, '/en/admin/support');
  await admin.goto(`/en/admin/support?q=${ref}`);
  await shot(admin, '04-admin-list');
  await admin.getByTestId('admin-ticket').click();
  await expect(admin.getByRole('heading', { level: 1 })).toContainText(tag);
  await expect(admin.locator('[data-testid="ticket-file"][data-scan="pending"]')).toHaveCount(4);
  const [f] = await sql<{ id: string }>(`select id from public.support_files where ticket_id = $1 and kind = 'image' limit 1`, [id]);
  expect((await admin.request.get(`/api/v1/support-files/${f!.id}`)).status()).toBeGreaterThanOrEqual(400);
  await scanner.up();
  await expect.poll(async () => (await job('rescan'), (await sql(`select 1 from public.support_files where ticket_id = $1 and scan_status = 'clean'`, [id])).length), { timeout: 60_000 }).toBe(4);
  await admin.reload();
  await expect(admin.locator('[data-testid="ticket-file"][data-scan="clean"]')).toHaveCount(4);
  expect((await admin.request.get(`/api/v1/support-files/${f!.id}`)).status()).toBe(200);

  // support: take it, note, reply
  await admin.getByLabel(t('supportAdmin.priority')).selectOption('high');
  await admin.getByLabel(t('supportAdmin.assigned')).selectOption(agent.id);
  await admin.getByTestId('admin-handle').getByRole('button', { name: t('supportAdmin.save') }).click();
  await expect(admin.getByText(t('supportAdmin.events.assigned').replace('{to}', '')).first()).toBeVisible();
  await admin.getByTestId('admin-note').locator('summary').click();
  await admin.locator('#note-body').fill('Looks like the photo viewer. Checking the last release.');
  await admin.getByRole('button', { name: t('supportAdmin.saveNote') }).click();
  await expect(admin.getByTestId('entry-note')).toBeVisible();
  await admin.locator('#reply-body').fill('Thank you, Devi. Which phone are you using?');
  await admin.locator('#reply-status').selectOption('awaiting_user');
  await admin.getByRole('button', { name: t('supportAdmin.sendReply') }).click();
  await expect(admin.getByTestId('entry-staff')).toBeVisible();
  await expect(admin.getByTestId('ticket-status')).toContainText(t('supportAdmin.waitingUser'));
  await shot(admin, '05-admin-ticket');

  // the reporter is told, reads the reply, never the note, and answers with more evidence
  await user.goto('/en/notifications');
  await expect(user.getByText(t('notifications.kinds.support_reply')).first()).toBeVisible();
  await shot(user, '06-notification', false);
  await user.goto('/en/support/tickets');
  await user.getByTestId('my-ticket').filter({ hasText: tag }).click();
  await expect(user.getByTestId('entry-staff')).toContainText('Which phone');
  await expect(user.getByTestId('entry-note')).toHaveCount(0);
  expect(await user.content()).not.toContain('Looks like the photo viewer');
  const reply = user.getByTestId('support-reply');
  await reply.getByRole('textbox').fill('A Samsung A54. Here is the list of products I tried.');
  await scanner.down();
  await reply.getByTestId('support-document').setInputFiles({ name: 'infected.txt', mimeType: 'text/plain', buffer: Buffer.from(EICAR) });
  await expect(items.first()).toHaveAttribute('data-phase', 'done');
  await reply.getByRole('button', { name: t('support.ticket.send') }).click();
  await expect(user.getByTestId('entry-user')).toHaveCount(2);
  await shot(user, '07-ticket');
  await scanner.up();
  await expect.poll(async () => (await job('rescan'), (await sql(`select 1 from public.support_files where ticket_id = $1 and scan_status = 'infected'`, [id])).length), { timeout: 60_000 }).toBe(1);

  // the unsafe file cannot be opened; support resolves; the reporter reopens
  await admin.reload();
  await expect(admin.getByText(t('support.files.blocked'))).toBeVisible();
  await admin.locator('#reply-body').fill('Fixed. Please try again.');
  await admin.locator('#reply-status').selectOption('resolved');
  await admin.getByRole('button', { name: t('supportAdmin.sendReply') }).click();
  await expect(admin.getByTestId('ticket-status')).toContainText(t('support.statuses.resolved'));
  await user.reload();
  await expect(user.getByTestId('ticket-status')).toContainText(t('support.statuses.resolved'));
  await reply.getByRole('textbox').fill('It still happens on two products.');
  await shot(user, '08-reopen');
  await reply.getByRole('button', { name: t('support.ticket.reopen') }).click();
  await expect(user.getByTestId('ticket-status')).not.toContainText(t('support.statuses.resolved'));

  // an email that failed for good is visible and can be sent again
  await sendMail();
  await sql(`update public.support_emails set status = 'failed', attempts = 8, last_error = 'resend_503', sent_at = null where ticket_id = $1 and kind = 'tech_new'`, [id]);
  await admin.reload();
  await expect(admin.getByText(t('supportAdmin.events.reopened'))).toBeVisible();
  const mails = admin.getByTestId('admin-emails');
  await expect(mails.locator('[data-kind="tech_new"]')).toHaveAttribute('data-status', 'failed');
  await shot(admin, '09-email-failed');
  await mails.getByRole('button', { name: t('supportAdmin.retry') }).click();
  await expect(mails.locator('[data-kind="tech_new"]')).toHaveAttribute('data-status', 'pending');
  await waitForMail(INBOX, { match: new RegExp(ref) });
  await sendMail();
  await admin.reload();
  await expect(mails.locator('[data-kind="tech_new"]')).toHaveAttribute('data-status', 'sent');

  // nobody else
  const other = await person(browser, like, 'other', project);
  await loginUi(other, stranger, 'en');
  expect((await other.goto(`/en/support/tickets/${id}`))!.status()).toBe(404);
  expect((await other.request.get(`/api/v1/support-files/${f!.id}`)).status()).toBeGreaterThanOrEqual(400);
  await other.goto('/en/admin/support');
  await expect(other.getByTestId('admin-ticket')).toHaveCount(0);
  await other.context().close();

  // suggestion, in every language, without sideways scrolling
  for (const l of ['ms', 'ta', 'zh-Hans'] as const) {
    await user.goto(`/${l}/support/new?type=suggestion`);
    await expect(user.getByLabel(t('support.form.description.suggestion', l))).toBeVisible();
    await expect(user.getByLabel(t('support.form.steps', l))).toHaveCount(0);
    await shot(user, `10-suggestion-${l}`);
  }
  await user.goto('/ms/support/new?type=suggestion');
  await user.getByLabel(t('support.form.area', 'ms')).selectOption('programmes');
  await user.getByLabel(t('support.form.subject', 'ms')).fill(`Penapis negeri ${tag}`);
  await user.getByLabel(t('support.form.description.suggestion', 'ms')).fill('Tambah penapis mengikut negeri.');
  await user.getByTestId('support-send').click();
  await expect(user.getByTestId('support-sent')).toBeVisible();
  await user.goto('/ms/support/tickets');
  await expect(user.getByTestId('my-ticket')).toHaveCount(2);
  await shot(user, '11-my-tickets');
  await user.context().close();
  await admin.context().close();
});
