import type { Diagnostics } from '@/lib/support';
import type { MailerLike } from './gov/notify';
import type { MailMessage } from './mailer';

/**
 * Emails for Help & Feedback (migration 430): a full copy of each report to the support inbox (SUPPORT_EMAIL) and a short confirmation
 * to the person who sent it. The report is already saved when these run; the database hands out due emails, limits the retries and
 * records the result. Files are never attached: the email links to the ticket, where sign-in and the virus scan apply.
 */

type Lang = 'en' | 'ms' | 'ta' | 'zh-Hans';
export interface ClaimedSupportEmail {
  id: string;
  kind: 'tech_new' | 'tech_update' | 'user_confirm';
  attempts: number;
  ticket_id: string;
  ref: string;
  ticket_kind: 'problem' | 'suggestion' | 'question' | 'complaint';
  area: string;
  subject: string;
  description: string;
  steps: string | null;
  diagnostics: Diagnostics | null;
  status: string;
  created_at: string;
  reporter_name: string | null;
  reporter_email: string;
  language: string;
  org_name: string | null;
  message: string | null;
  files: number;
}

const BRAND = '#981b40';
const PLAIN_ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const KIND = { problem: 'Problem', suggestion: 'Suggestion', question: 'Support question', complaint: 'Complaint' } as const;
const AREA: Record<string, string> = {
  login: 'Registration and login', profile: 'Business profiles', directory: 'Business directory', marketplace: 'Marketplace', posts: 'Posts and community feed',
  messaging: 'Messaging', quotations: 'Quotations and agreements', programmes: 'Government programmes', news: 'News and bulletins', membership: 'Membership', other: 'Other',
};
const DIAG: Record<string, string> = { page: 'Page', browser: 'Browser', os: 'System', device: 'Device', screen: 'Screen', language: 'Language', time: 'Time on device', release: 'App version', error: 'Error reference' };

const CONFIRM: Record<Lang, { subject: (ref: string) => string; title: string; line: string; ref: string; about: string; button: string; note: string; footer: string }> = {
  en: {
    subject: (r) => `We received your message (${r})`, title: 'We received your message', line: 'Thank you. The INOK team will read it and reply in the app.',
    ref: 'Reference', about: 'Subject', button: 'View your ticket', note: 'Please reply in the app. This mailbox is not read.',
    footer: 'You got this email because you wrote to INOK from Help & Feedback.',
  },
  ms: {
    subject: (r) => `Kami telah menerima mesej anda (${r})`, title: 'Kami telah menerima mesej anda', line: 'Terima kasih. Pasukan INOK akan membacanya dan membalas dalam aplikasi.',
    ref: 'Rujukan', about: 'Perkara', button: 'Lihat tiket anda', note: 'Sila balas dalam aplikasi. Peti mel ini tidak dibaca.',
    footer: 'Anda menerima e-mel ini kerana anda menulis kepada INOK melalui Bantuan & Maklum Balas.',
  },
  ta: {
    subject: (r) => `உங்கள் செய்தி கிடைத்தது (${r})`, title: 'உங்கள் செய்தி கிடைத்தது', line: 'நன்றி. INOK குழு அதைப் படித்து செயலியில் பதிலளிக்கும்.',
    ref: 'குறிப்பு எண்', about: 'தலைப்பு', button: 'உங்கள் டிக்கெட்டைப் பார்க்க', note: 'செயலியில் பதிலளிக்கவும். இந்த அஞ்சல் பெட்டி படிக்கப்படுவதில்லை.',
    footer: 'உதவி & கருத்து பகுதியில் INOK-க்கு நீங்கள் எழுதியதால் இந்த மின்னஞ்சல் வந்தது.',
  },
  'zh-Hans': {
    subject: (r) => `我们已收到您的留言（${r}）`, title: '我们已收到您的留言', line: '谢谢。INOK 团队会查看，并在应用内回复您。',
    ref: '编号', about: '主题', button: '查看您的工单', note: '请在应用内回复，此邮箱无人查看。',
    footer: '您收到此邮件，是因为您通过“帮助与反馈”联系了 INOK。',
  },
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** One line, for a subject: nothing a person typed can add a header or break the layout. */
const oneLine = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim().slice(0, max);

function layout(o: { lang: Lang; title: string; ref: string; body: string; link: string; button: string; footer: string }): string {
  return `<!doctype html><html lang="${o.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(o.title)}</title></head>
<body style="margin:0;padding:0;background:#f8f5f3;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f5f3;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;">
<tr><td style="background:${BRAND};padding:18px 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="color:#ffffff;font-size:22px;font-weight:700;letter-spacing:2px;">INOK</td><td align="right" style="color:#ffffff;font-size:14px;font-weight:700;">${esc(o.ref)}</td></tr></table></td></tr>
<tr><td style="padding:28px;"><h1 style="margin:0 0 16px;font-size:20px;line-height:1.35;color:#171717;">${esc(o.title)}</h1>${o.body}
<p style="margin:24px 0 0;"><a href="${esc(o.link)}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 22px;border-radius:10px;">${esc(o.button)}</a></p></td></tr>
<tr><td style="padding:16px 28px 22px;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.5;color:#5b6b82;">${esc(o.footer)}</td></tr></table></td></tr></table></body></html>`;
}

const rowsHtml = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;font-size:14px;line-height:1.5;">${rows
    .map(([k, v]) => `<tr><td style="padding:5px 12px 5px 0;color:#5b6b82;width:130px;vertical-align:top;">${esc(k)}</td><td style="padding:5px 0;color:#171717;word-break:break-word;">${esc(v)}</td></tr>`)
    .join('')}</table>`;
const block = (title: string, text: string) =>
  `<h2 style="margin:0 0 6px;font-size:14px;color:#171717;">${esc(title)}</h2><p style="margin:0 0 20px;font-size:15px;line-height:1.55;color:#222;white-space:pre-wrap;word-break:break-word;">${esc(text)}</p>`;

export function buildSupportEmail(e: ClaimedSupportEmail, siteUrl: string, supportEmail: string): MailMessage {
  const site = siteUrl.replace(/\/$/, '');
  const idempotencyKey = `support-email/${e.id}`;
  if (e.kind === 'user_confirm') {
    if (!PLAIN_ADDRESS.test(e.reporter_email)) throw new Error('invalid recipient address');
    const lang: Lang = e.language in CONFIRM ? (e.language as Lang) : 'en';
    const c = CONFIRM[lang];
    const link = `${site}/${lang}/support/tickets/${e.ticket_id}`;
    const body = `<p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#222;">${esc(c.line)}</p>${rowsHtml([[c.ref, e.ref], [c.about, e.subject]])}<p style="margin:0;font-size:14px;line-height:1.5;color:#5b6b82;">${esc(c.note)}</p>`;
    return {
      to: e.reporter_email, subject: c.subject(e.ref), idempotencyKey,
      text: `${c.title}\n\n${c.line}\n\n${c.ref}: ${e.ref}\n${c.about}: ${e.subject}\n\n${c.button}: ${link}\n\n${c.note}\n\n${c.footer}`,
      html: layout({ lang, title: c.title, ref: e.ref, body, link, button: c.button, footer: c.footer }),
    };
  }
  if (!PLAIN_ADDRESS.test(supportEmail)) throw new Error('invalid recipient address');
  const link = `${site}/en/admin/support/${e.ticket_id}`;
  const update = e.kind === 'tech_update';
  const when = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(e.created_at));
  const rows: [string, string][] = [
    ['Reference', e.ref],
    ['Type', KIND[e.ticket_kind]],
    ['Section', AREA[e.area] ?? e.area],
    ['From', e.reporter_name ? `${e.reporter_name} (${e.reporter_email})` : e.reporter_email],
    ...(e.org_name ? ([['Business', e.org_name]] as [string, string][]) : []),
    ['Sent', `${when} (Malaysia)`],
    ...(e.files > 0 ? ([['Attachments', `${e.files} (open them in the ticket)`]] as [string, string][]) : []),
  ];
  const parts: [string, string][] = update
    ? [['New reply', e.message ?? '']]
    : [['Description', e.description], ...(e.steps ? ([['Steps to reproduce', e.steps]] as [string, string][]) : [])];
  const diag = update ? [] : Object.entries(e.diagnostics ?? {}).filter(([k, v]) => k in DIAG && typeof v === 'string').map(([k, v]) => [DIAG[k]!, v as string] as [string, string]);
  const title = oneLine(e.subject, 150);
  const footer = 'Only INOK support staff can open this link. They must sign in first.';
  return {
    to: supportEmail, idempotencyKey,
    subject: `[${e.ref}] ${update ? 'New reply' : KIND[e.ticket_kind]}: ${oneLine(e.subject, 120)}`,
    text: [title, rows.map(([k, v]) => `${k}: ${v}`).join('\n'), ...parts.map(([k, v]) => `${k}:\n${v}`), ...(diag.length ? [`Technical details:\n${diag.map(([k, v]) => `${k}: ${v}`).join('\n')}`] : []), `Open the ticket: ${link}`, footer].join('\n\n'),
    html: layout({
      lang: 'en', title, ref: e.ref, link, button: 'Open the ticket', footer,
      body: rowsHtml(rows) + parts.map(([k, v]) => block(k, v)).join('') + (diag.length ? `<h2 style="margin:0 0 6px;font-size:14px;color:#171717;">Technical details</h2>${rowsHtml(diag)}` : ''),
    }),
  };
}

export interface SupportEmailDeps {
  rpc: (name: 'service_claim_support_emails' | 'service_mark_support_email', args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  mailer: MailerLike | null;
  siteUrl: string;
  supportEmail: string | undefined;
}

/** One bounded run. Logs carry the queue id and an error code only, never an address or what a person wrote. */
export async function runSupportEmailsOnce(d: SupportEmailDeps): Promise<{ claimed: number; accepted: number; failed: number }> {
  const out = { claimed: 0, accepted: 0, failed: 0 };
  const claim = await d.rpc('service_claim_support_emails', { p_limit: 10 });
  if (claim.error) throw new Error(`claim: ${claim.error.message}`);
  for (const e of (claim.data ?? []) as ClaimedSupportEmail[]) {
    out.claimed += 1;
    const mark = (ok: boolean, error: string | null, provider: string | null) => d.rpc('service_mark_support_email', { p_id: e.id, p_ok: ok, p_error: error, p_provider: provider });
    let error: string | null = null;
    let provider: string | null = null;
    if (!d.mailer) error = 'mailer_not_configured';
    else if (e.kind !== 'user_confirm' && !d.supportEmail) error = 'support_email_not_configured';
    else {
      try {
        const id = await d.mailer.send(buildSupportEmail(e, d.siteUrl, d.supportEmail ?? ''));
        provider = typeof id === 'string' ? id : null;
      } catch (err) {
        error = (err as Error).name === 'MailSendError' ? (err as Error).message : `send_failed:${(err as Error).name}`;
      }
    }
    await mark(error === null, error, provider);
    if (error === null) out.accepted += 1;
    else {
      out.failed += 1;
      console.error('support email failed', { email: e.id, attempt: e.attempts, error });
    }
  }
  return out;
}
