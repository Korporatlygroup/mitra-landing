import { LOCALES } from '@/i18n/locales';
import { messagesFor, type Locale } from '@/i18n/messages';
import { assess, type ConditionSet } from '@/lib/conditions';
import type { AssistanceProfile } from '@/lib/gov-matching';
import { unsubscribeUrls } from './email-links';
import type { MailerLike } from './gov/notify';
import type { GovRpc } from './gov/worker';

/**
 * News digest, weekly or fortnightly as each person chose. The database returns only people who consented, are not
 * suppressed and have not been emailed inside their own period. Posts follow their topics, language, industry and state.
 * A claim row (user + ISO week) makes the send at-most-once; if the provider refuses, the claim is released so the next run
 * tries again. No posts means no email. Every email carries a one-click unsubscribe link.
 */

export interface DigestDeps {
  rpc: GovRpc;
  mailer: MailerLike | null;
  siteUrl: string;
  now?: Date;
  /** How many optional emails the daily budget still allows. */
  room?: number;
  /** The business answers of one reader, for opportunities that state provider conditions. */
  profilesFor?: (userId: string) => Promise<AssistanceProfile[]>;
}
export interface DigestSummary {
  candidates: number;
  sent: number;
  skippedNoPosts: number;
  skippedAlreadySent: number;
  failed: number;
  email_unavailable: boolean;
}

interface Candidate {
  user_id: string;
  email: string;
  language: Locale;
  frequency?: 'weekly' | 'fortnightly';
  token: string;
  last_sent?: string | null;
  topics: string[];
  sectors?: string[];
  states?: string[];
}
interface Post {
  id: string;
  title: string;
  summary: string;
  category: string;
}

/** ISO 8601 week key, e.g. 2026-W46. */
export function isoWeekKey(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

const dig = (locale: Locale, key: string): string => {
  const tree = (messagesFor(locale) as { news2?: { digest?: Record<string, string> } }).news2?.digest;
  return tree?.[key] ?? '';
};
const langOf = (l: string): Locale => ((LOCALES as readonly string[]).includes(l) ? (l as Locale) : 'en');

/** One run stays inside the Worker's limits; whoever is left is picked up by the next run. */
const MAX_PER_RUN = 20;

export function buildDigest(c: Pick<Candidate, 'language' | 'token'>, posts: Post[], siteUrl: string) {
  const lang = langOf(c.language);
  const base = siteUrl.replace(/\/+$/, '');
  const stop = unsubscribeUrls(base, c.token, lang);
  const lines = [dig(lang, 'intro'), ''];
  for (const p of posts) lines.push(p.title, p.summary, `${dig(lang, 'read')}: ${base}/${lang}/news/${p.id}`, '');
  lines.push('--', `${dig(lang, 'unsubscribeNote')} ${base}/${lang}/news`, `${dig(lang, 'unsubscribeLink')} ${stop.page}`);
  return { subject: dig(lang, 'subject'), text: lines.join('\n'), headers: stop.headers };
}

export async function runNewsDigestOnce(deps: DigestDeps): Promise<DigestSummary> {
  const out: DigestSummary = { candidates: 0, sent: 0, skippedNoPosts: 0, skippedAlreadySent: 0, failed: 0, email_unavailable: false };
  const now = deps.now ?? new Date();
  const week = isoWeekKey(now);
  const cand = await deps.rpc('news_digest_candidates');
  if (cand.error) throw new Error(`digest: ${cand.error.message}`);
  const list = (cand.data ?? []) as Candidate[];
  out.candidates = list.length;
  for (const c of list) {
    if (out.sent + out.failed >= Math.min(MAX_PER_RUN, deps.room ?? MAX_PER_RUN)) break; // the rest waits for a later run
    if (c.topics.length === 0) {
      out.skippedNoPosts++;
      continue;
    }
    const days = c.frequency === 'fortnightly' ? 14 : 7;
    const postsRes = await deps.rpc('news_digest_items', {
      // Since the last email (so nothing repeats), at most 30 days back; a first email covers one period.
      p_since: new Date(c.last_sent ? Math.max(Date.parse(c.last_sent), now.getTime() - 30 * 86400000) : now.getTime() - days * 86400000).toISOString(),
      p_language: langOf(c.language),
      p_topics: c.topics,
      p_sectors: c.sectors ?? [],
      p_states: c.states ?? [],
    });
    // The same matcher as the hub and the notices: an opportunity with provider conditions is only emailed to a reader whose
    // own business matches them. A missing answer is not a match.
    const all = (postsRes.data ?? []) as (Post & { conditions?: ConditionSet | null })[];
    const profiles = deps.profilesFor && all.some((p) => p.conditions) ? await deps.profilesFor(c.user_id) : [];
    const posts = all.filter((p) => !p.conditions || profiles.some((profile) => assess({ conditions: p.conditions }, profile).outcome === 'match')).slice(0, 8);
    if (postsRes.error || posts.length === 0) {
      out.skippedNoPosts++;
      continue;
    }
    if (!deps.mailer) {
      out.email_unavailable = true;
      continue; // nothing claimed: a later run with a mailer sends it
    }
    const claim = await deps.rpc('news_digest_claim', { p_user: c.user_id, p_week: week });
    if (claim.error || claim.data !== true) {
      out.skippedAlreadySent++;
      continue;
    }
    try {
      const mail = buildDigest(c, posts, deps.siteUrl);
      await deps.mailer.send({ to: c.email, ...mail, idempotencyKey: `digest:${c.user_id}:${week}` });
      out.sent++;
    } catch {
      out.failed++;
      await deps.rpc('news_digest_release', { p_user: c.user_id, p_week: week });
    }
  }
  return out;
}
