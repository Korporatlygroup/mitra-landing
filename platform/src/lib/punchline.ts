import data from '../../content/punchlines.json';
import type { PublicOpportunity } from './public-opportunity';

type Entry = { source_hash: string } & Record<string, string>;
const ENTRIES = data.entries as Record<string, Entry>;
const MAX = 110;

/** The programme slug from a record path, or null for events, tenders and resources. */
const slugOf = (path: string) => (/^\/business-help\/(?!opportunities\/)([a-z0-9-]{3,120})$/.exec(path) ?? [])[1] ?? null;

/**
 * A complete sentence taken from the published summary: the first sentence when it is short enough, else null. Never an ellipsis,
 * never a cut-off fragment.
 */
export function firstSentence(summary: string | null | undefined): string | null {
  const s = (summary ?? '').trim();
  if (!s) return null;
  const m = /^(.+?[.!?])(\s|$)/.exec(s.endsWith('…') ? s.slice(0, -1) : s);
  const one = m ? m[1]! : s.endsWith('…') ? null : /[.!?]$/.test(s) ? s : `${s}.`;
  return one && one.length <= MAX && !one.includes('…') ? one : null;
}

/**
 * The one-line description shown on a card. A reviewed punchline (content/punchlines.json) is used while the published description it was
 * written from is unchanged (hash match); otherwise the first complete sentence of the published summary; otherwise nothing.
 * Translations are first drafts that need native review (see the file's `review` map). Restricted details are never part of it.
 */
export function punchline(item: Pick<PublicOpportunity, 'path' | 'summary' | 'descHash'>, locale: string): string | null {
  const slug = slugOf(item.path);
  const e = slug ? ENTRIES[slug] : undefined;
  if (e && item.descHash && e.source_hash === item.descHash) return e[`punchline_${locale}`] ?? e.punchline_en ?? null;
  return firstSentence(item.summary);
}

/** Every language at once (for the public feed): reviewed lines while the hash matches, else only the derived English sentence for all. */
export function punchlines(item: Pick<PublicOpportunity, 'path' | 'summary' | 'descHash'>): Record<'en' | 'ms' | 'ta' | 'zh-Hans', string | null> {
  return { en: punchline(item, 'en'), ms: punchline(item, 'ms'), ta: punchline(item, 'ta'), 'zh-Hans': punchline(item, 'zh-Hans') };
}
