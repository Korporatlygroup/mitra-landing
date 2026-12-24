import type { NextRequest } from 'next/server';
import { bearerMatches } from '@/lib/http-safety';
import { runActivitySummariesOnce } from '@/server/activity-summary';
import { MailConfigError } from '@/server/mailer';
import type { MailerLike } from '@/server/gov/notify';
import { announceOpportunities } from '@/server/opportunity-distribution';
import * as priv from '@/server/privileged';
import { runSupportEmailsOnce } from '@/server/support-email';
import { getMailer } from '@/server/tracked-mailer';

export const dynamic = 'force-dynamic';
// One bounded batch per call (at most 10 support emails and 10 summaries). Started by the Cron Trigger every two minutes; overlapping runs are safe (row locks).
export const maxDuration = 60;

const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };

/** Support email and activity summary run. Disabled (404) without CRON_SECRET; otherwise needs `Authorization: Bearer ${CRON_SECRET}`. */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return new Response(JSON.stringify({ ok: false }), { status: 404, headers });
  if (!bearerMatches(request.headers.get('authorization'), secret)) {
    return new Response(JSON.stringify({ ok: false }), { status: 401, headers: { ...headers, 'WWW-Authenticate': 'Bearer' } });
  }
  let mailer: MailerLike | null = null;
  let optional: MailerLike | null = null;
  try {
    mailer = getMailer(priv.recordEmail);
    optional = getMailer(priv.recordEmail, 'optional');
  } catch (err) {
    if (!(err instanceof MailConfigError)) throw err;
  }
  // Due article reminders become in-app notices (never email). A failure here must not stop the email run.
  const reminders = await priv.newsRemindersRpc().catch(() => 0);
  const opportunities = await announceOpportunities(priv.opportunityRpc);
  const siteUrl = process.env.SITE_URL ?? 'http://127.0.0.1:3000';
  // Help & Feedback emails. Their own queue: a failure here must not stop the notification emails.
  const support = await runSupportEmailsOnce({ rpc: priv.supportEmailRpc, mailer, siteUrl, supportEmail: process.env.SUPPORT_EMAIL }).catch((err: Error) => {
    console.error('support email run failed', { name: err.name });
    return null;
  });
  try {
    const summary = await runActivitySummariesOnce({ rpc: priv.notifyEmailRpc, mailer: optional, siteUrl });
    return new Response(JSON.stringify({ ok: true, reminders, opportunities, support, ...summary }), { status: 200, headers });
  } catch (err) {
    console.error('activity summary run failed', { name: (err as Error).name });
    return new Response(JSON.stringify({ ok: false }), { status: 500, headers });
  }
}
