import { notificationTarget } from '@/lib/notification-ui';
import type { NotificationRow } from '@/server/services/verification';
import { unsubscribeUrls } from './email-links';
import type { MailMessage } from './mailer';
import type { MailerLike } from './gov/notify';

/**
 * One summary email for activity that is still waiting (migration 431). The database decides who gets one and when: it waits an hour,
 * drops what was read or dealt with, allows one summary per person in 24 hours and stops at the daily budget. This module only decides
 * the words. A summary says how many things of each kind are waiting and links to the app, where sign-in applies: it never carries
 * names, prices, messages or anything about another business.
 */

type Locale = 'en' | 'ms' | 'ta' | 'zh-Hans';
type Group = 'message' | 'quote' | 'order' | 'request' | 'sourcing' | 'review' | 'support' | 'other';
const ORDER: Group[] = ['message', 'quote', 'order', 'request', 'sourcing', 'review', 'support', 'other'];

const BRAND = '#981b40';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAIN_ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

interface Copy {
  subject: (n: number) => string; title: string; intro: string; line: Record<Group, (n: number) => string>;
  open: string; why: string; settings: string; stop: string; footer: string;
}
const en = (one: string, many: string) => (n: number) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
const COPY: Record<Locale, Copy> = {
  en: {
    subject: (n) => (n === 1 ? 'INOK: 1 thing is waiting for you' : `INOK: ${n} things are waiting for you`),
    title: 'Waiting for you on INOK', intro: 'You have not opened these yet:',
    line: {
      message: en('unread message or enquiry', 'unread messages and enquiries'), quote: en('quotation update', 'quotation updates'),
      order: en('agreement update', 'agreement updates'), request: en('buyer request update', 'buyer request updates'),
      sourcing: en('sourcing update', 'sourcing updates'), review: en('review or approval update', 'review and approval updates'),
      support: en('reply from INOK support', 'replies from INOK support'), other: en('other update', 'other updates'),
    },
    open: 'Open INOK', why: 'Sign in to see the details. For your privacy this email does not include them.',
    settings: 'Change your email settings', stop: 'Stop these summaries', footer: 'INOK sends at most one activity summary a day.',
  },
  ms: {
    subject: (n) => `INOK: ${n} perkara menunggu anda`,
    title: 'Menunggu anda di INOK', intro: 'Anda belum membuka perkara ini:',
    line: {
      message: (n) => `${n} mesej atau pertanyaan belum dibaca`, quote: (n) => `${n} kemas kini sebut harga`, order: (n) => `${n} kemas kini perjanjian`,
      request: (n) => `${n} kemas kini permintaan pembeli`, sourcing: (n) => `${n} kemas kini sumber bekalan`, review: (n) => `${n} kemas kini semakan atau kelulusan`,
      support: (n) => `${n} balasan daripada sokongan INOK`, other: (n) => `${n} kemas kini lain`,
    },
    open: 'Buka INOK', why: 'Log masuk untuk melihat butirannya. Demi privasi anda, e-mel ini tidak menyertakannya.',
    settings: 'Tukar tetapan e-mel anda', stop: 'Hentikan ringkasan ini', footer: 'INOK menghantar paling banyak satu ringkasan aktiviti sehari.',
  },
  ta: {
    subject: (n) => `INOK: ${n} விஷயங்கள் உங்களுக்காகக் காத்திருக்கின்றன`,
    title: 'INOK-இல் உங்களுக்காகக் காத்திருப்பவை', intro: 'இவற்றை நீங்கள் இன்னும் திறக்கவில்லை:',
    line: {
      message: (n) => `படிக்காத செய்திகள், விசாரணைகள்: ${n}`, quote: (n) => `விலைப்புள்ளி புதுப்பிப்புகள்: ${n}`, order: (n) => `ஒப்பந்தப் புதுப்பிப்புகள்: ${n}`,
      request: (n) => `வாங்குபவர் கோரிக்கை புதுப்பிப்புகள்: ${n}`, sourcing: (n) => `மூலப்பொருள் தேடல் புதுப்பிப்புகள்: ${n}`, review: (n) => `மதிப்பாய்வு, ஒப்புதல் புதுப்பிப்புகள்: ${n}`,
      support: (n) => `INOK உதவிக் குழுவின் பதில்கள்: ${n}`, other: (n) => `மற்ற புதுப்பிப்புகள்: ${n}`,
    },
    open: 'INOK ஐத் திறக்கவும்', why: 'விவரங்களைக் காண உள்நுழையவும். உங்கள் தனியுரிமைக்காக இந்த மின்னஞ்சலில் அவை சேர்க்கப்படவில்லை.',
    settings: 'மின்னஞ்சல் அமைப்புகளை மாற்ற', stop: 'இந்தச் சுருக்கங்களை நிறுத்த', footer: 'INOK ஒரு நாளைக்கு அதிகபட்சம் ஒரு செயல்பாட்டுச் சுருக்கம் மட்டுமே அனுப்பும்.',
  },
  'zh-Hans': {
    subject: (n) => `INOK：有 ${n} 件事等您处理`,
    title: 'INOK 上等您处理的事项', intro: '以下内容您还没有打开：',
    line: {
      message: (n) => `${n} 条未读消息或询价`, quote: (n) => `${n} 条报价单动态`, order: (n) => `${n} 条协议动态`, request: (n) => `${n} 条采购需求动态`,
      sourcing: (n) => `${n} 条寻源动态`, review: (n) => `${n} 条审核动态`, support: (n) => `${n} 条 INOK 客服回复`, other: (n) => `${n} 条其他动态`,
    },
    open: '打开 INOK', why: '请登录查看详情。为保护您的隐私，邮件中不包含具体内容。',
    settings: '更改邮件设置', stop: '停止接收此类摘要', footer: 'INOK 每天最多发送一封动态摘要。',
  },
};

export interface SummaryItem { kind: string; count: number; entity_type: string | null; entity_id: string | null; org_id: string | null }
export interface ClaimedSummary { summary_id: string; email: string; language: string; items: SummaryItem[]; unsubscribe_token: string; attempts: number }

export function groupOf(kind: string): Group {
  const k = kind.replace('.', '_');
  if (k === 'request_question' || k === 'sourcing_message' || k === 'sourcing_reply') return 'message';
  switch (k.split('_')[0]) {
    case 'enquiry': return 'message';
    case 'quote': return 'quote';
    case 'order': return 'order';
    case 'request': return 'request';
    case 'sourcing': return 'sourcing';
    case 'listing': case 'verification': case 'supplier': case 'product': case 'partner': return 'review';
    case 'support': return 'support';
    default: return 'other';
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** One thing waiting: its own page. Several: the notification centre. Only well-formed ids are used. */
export function linkPath(items: SummaryItem[]): string {
  const i = items[0];
  if (items.length !== 1 || !i || !i.entity_id || !UUID.test(i.entity_id)) return '/notifications';
  const org = i.org_id && UUID.test(i.org_id) ? i.org_id : null;
  return notificationTarget({ kind: i.kind, entity_type: i.entity_type, entity_id: i.entity_id, org_id: org } as NotificationRow) ?? '/notifications';
}

export function buildActivitySummary(row: ClaimedSummary, siteUrl: string): MailMessage {
  if (!PLAIN_ADDRESS.test(row.email)) throw new Error('invalid recipient address');
  const lang: Locale = row.language in COPY ? (row.language as Locale) : 'en';
  const c = COPY[lang];
  const site = siteUrl.replace(/\/$/, '');
  const counts = new Map<Group, number>();
  for (const i of row.items) counts.set(groupOf(i.kind), (counts.get(groupOf(i.kind)) ?? 0) + i.count);
  const lines = ORDER.filter((g) => counts.has(g)).map((g) => c.line[g](counts.get(g)!));
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const link = `${site}/${lang}${linkPath(row.items)}`;
  const settings = `${site}/${lang}/account?section=notifications`;
  const stop = unsubscribeUrls(site, row.unsubscribe_token, lang, 'activity');
  const text = `${c.intro}\n\n${lines.map((l) => `- ${l}`).join('\n')}\n\n${c.open}: ${link}\n\n${c.why}\n\n${c.settings}: ${settings}\n${c.stop}: ${stop.page}\n\n${c.footer}`;
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(c.title)}</title></head>
<body style="margin:0;padding:0;background:#f7f4ee;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f4ee;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;">
<tr><td style="background:${BRAND};padding:20px 28px;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:2px;">INOK</td></tr>
<tr><td style="padding:28px;"><h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#171717;">${esc(c.title)}</h1>
<p style="margin:0 0 12px;font-size:16px;line-height:1.5;color:#222;">${esc(c.intro)}</p>
<ul style="margin:0 0 24px;padding:0 0 0 20px;font-size:16px;line-height:1.7;color:#222;">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
<p style="margin:0 0 24px;"><a href="${esc(link)}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 24px;border-radius:8px;">${esc(c.open)}</a></p>
<p style="margin:0;font-size:14px;line-height:1.5;color:#555;">${esc(c.why)}</p></td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #eee;font-size:13px;line-height:1.7;color:#666;">${esc(c.footer)}<br><a href="${esc(settings)}" style="color:${BRAND};">${esc(c.settings)}</a> &nbsp; <a href="${esc(stop.page)}" style="color:${BRAND};">${esc(c.stop)}</a></td></tr></table></td></tr></table></body></html>`;
  // The key is the summary: a repeated send of the same one is dropped by the provider for 24 hours.
  return { to: row.email, subject: c.subject(total), text, html, headers: stop.headers, idempotencyKey: `activity-summary/${row.summary_id}` };
}

export interface SummaryDeps {
  rpc: (name: 'claim_activity_summaries' | 'mark_activity_summary', args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  mailer: MailerLike | null;
  siteUrl: string;
  batch?: number;
}
export interface SummaryRun { claimed: number; accepted: number; failed: number; email_unavailable: boolean }

/** One bounded run. A summary counts as sent only after the provider accepted it. Logs carry the id and an error code, never an address. */
export async function runActivitySummariesOnce(deps: SummaryDeps): Promise<SummaryRun> {
  const out: SummaryRun = { claimed: 0, accepted: 0, failed: 0, email_unavailable: !deps.mailer };
  if (!deps.mailer) return out; // nothing is claimed, so nothing uses up a try
  const claim = await deps.rpc('claim_activity_summaries', { p_limit: deps.batch ?? 10 });
  if (claim.error) throw new Error(`claim: ${claim.error.message}`);
  for (const row of (claim.data ?? []) as ClaimedSummary[]) {
    out.claimed += 1;
    let error: string | null = null;
    let provider: string | null = null;
    try {
      const id = await deps.mailer.send(buildActivitySummary(row, deps.siteUrl));
      provider = typeof id === 'string' ? id : null;
    } catch (err) {
      error = ((err as Error).name === 'MailSendError' ? (err as Error).message : `send_failed:${(err as Error).name}`).slice(0, 200);
    }
    await deps.rpc('mark_activity_summary', { p_id: row.summary_id, p_ok: error === null, p_error: error, p_provider: provider });
    if (error === null) out.accepted += 1;
    else {
      out.failed += 1;
      console.error('activity summary failed', { summary: row.summary_id, attempt: row.attempts, error });
    }
  }
  return out;
}
