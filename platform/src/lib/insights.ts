import { todayMy } from './dates';
import type { NewsCategory, NewsItem, NewsTag } from '@/server/services/news';
import photoManifest from '../../content/news-photos/manifest.json';
import { assess, type ConditionSet } from './conditions';
import type { AssistanceProfile } from './gov-matching';

/** Pure helpers for the Business Insights hub: public addresses, recommendation reasons, social text and traffic sources. */

export function siteOrigin(url = process.env.SITE_URL): string {
  return (url ?? '').trim().replace(/\/+$/, '') || 'https://app.inok.my';
}

/** One indexable address per article: the interface language that matches the article's own language. */
export function articlePath(a: { slug: string; language: string }): string {
  return `/${a.language}/news/${a.slug}`;
}

export function coverUrl(path: string | null | undefined, base = process.env.NEXT_PUBLIC_SUPABASE_URL): string | null {
  return path && base ? `${base.replace(/\/+$/, '')}/storage/v1/object/public/insight-covers/${path}` : null;
}

/** The original illustration for a category, used when an article has no picture of its own. */
export function illustrationUrl(category: string): string {
  return `/news-art/${/^[a-z_]+$/.test(category) ? category : 'news'}.svg`;
}

/** Where a licensed cover photograph came from (its Commons page and licence), for the credit line; null for any other picture. */
export function photoSource(slug: string, credit: string | null | undefined): { source: string; licence: string; licenceName: string } | null {
  if (!credit?.endsWith('via Wikimedia Commons')) return null;
  const a = photoManifest.articles.find((x) => x.slug === slug);
  return a ? { source: a.source_url, licence: a.licence_url, licenceName: a.licence } : null;
}

/** The small copy of a cover, when one was made (paths ending "-w" have a "-s" sibling). */
export function coverSrcSet(path: string | null | undefined, base = process.env.NEXT_PUBLIC_SUPABASE_URL): string | undefined {
  const wide = coverUrl(path, base);
  return wide && /-w\.[a-z]+$/.test(wide) ? `${wide.replace(/-w(\.[a-z]+)$/, '-s$1')} 640w, ${wide} 1600w` : undefined;
}

export function fileUrl(path: string, downloadAs?: string, base = process.env.NEXT_PUBLIC_SUPABASE_URL): string | null {
  return base ? `${base.replace(/\/+$/, '')}/storage/v1/object/public/insight-files/${path}${downloadAs ? `?download=${encodeURIComponent(downloadAs)}` : ''}` : null;
}

/** The video id of a YouTube address, or null. Only YouTube is an approved provider. */
/** A date and time typed into the editor is Malaysia time (UTC+8, no daylight saving), whatever the server clock says. */
export function malaysiaTimeToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const when = new Date(`${value}:00+08:00`);
  return Number.isNaN(when.getTime()) ? null : when.toISOString();
}

export function youtubeId(input: string): string | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^(www|m)\./, '');
  const id = host === 'youtu.be' ? u.pathname.slice(1) : host === 'youtube.com' ? (u.pathname === '/watch' ? u.searchParams.get('v') : (/^\/(shorts|embed|live)\/([^/]+)$/.exec(u.pathname)?.[2] ?? null)) : null;
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

export type Template = 'funding' | 'event' | 'guide' | 'story' | 'announcement' | 'news';
export function templateOf(category: NewsCategory): Template {
  if (category === 'grants' || category === 'financing' || category === 'equipment' || category === 'deadlines') return 'funding';
  if (category === 'trade_fairs' || category === 'training') return 'event';
  if (category === 'guides') return 'guide';
  if (category === 'stories') return 'story';
  if (category === 'policy') return 'announcement';
  return 'news';
}

/** An all-day calendar entry (RFC 5545) with a reminder the day before. */
export function calendarFile(e: { uid: string; title: string; starts: string; ends?: string | null; location?: string | null; url: string }): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const day = (d: string) => d.replace(/-/g, '');
  const next = new Date(`${e.ends || e.starts}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//INOK//Business insights//EN', 'BEGIN:VEVENT',
    `UID:${e.uid}@inok.my`, `DTSTAMP:${day(e.starts)}T000000Z`,
    `DTSTART;VALUE=DATE:${day(e.starts)}`, `DTEND;VALUE=DATE:${day(next.toISOString().slice(0, 10))}`,
    `SUMMARY:${esc(e.title)}`, ...(e.location ? [`LOCATION:${esc(e.location)}`] : []), `URL:${e.url}`,
    'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

export const CHANNELS = ['linkedin', 'facebook', 'instagram', 'whatsapp'] as const;
export type Channel = (typeof CHANNELS)[number];

export function campaignLink(url: string, channel: Channel, slug: string): string {
  const u = new URL(url);
  u.searchParams.set('utm_source', channel);
  u.searchParams.set('utm_medium', 'social');
  u.searchParams.set('utm_campaign', slug.slice(0, 60));
  return u.toString();
}

export function hashtags(words: string[]): string {
  const tags = ['INOK', ...words]
    .map((w) => w.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).map((p) => p[0]!.toUpperCase() + p.slice(1)).join(''))
    .filter(Boolean);
  return [...new Set(tags)].slice(0, 8).map((t) => `#${t}`).join(' ');
}

/** Ready-to-copy text for the marketing team. Built only from what the editor wrote, so it never adds a claim. */
export function socialKit(a: { title: string; summary: string; social_summary?: string | null; slug: string; language: string; keywords: string[]; category: string }, origin = siteOrigin()) {
  const url = `${origin}${articlePath(a)}`;
  const short = a.social_summary?.trim() || a.summary;
  const tags = hashtags(a.keywords.length ? a.keywords : [a.category]);
  const link = (c: Channel) => campaignLink(url, c, a.slug);
  return {
    url,
    title: a.title,
    short,
    hashtags: tags,
    captions: {
      linkedin: `${a.title}\n\n${short}\n\n${link('linkedin')}\n\n${tags}`,
      facebook: `${short}\n\n${a.title}: ${link('facebook')}\n\n${tags}`,
      // Instagram captions cannot carry a clickable link.
      instagram: `${a.title}\n\n${short}\n\napp.inok.my\n\n${tags}`,
    },
    links: Object.fromEntries(CHANNELS.map((c) => [c, link(c)])) as Record<Channel, string>,
  };
}

export const SOURCES = ['direct', 'search', 'linkedin', 'facebook', 'instagram', 'whatsapp', 'email', 'internal', 'other'] as const;
export type Source = (typeof SOURCES)[number];

export function trafficSource(utm: string | null, referrer: string, ownHost: string): Source {
  const tagged = (utm ?? '').toLowerCase();
  if ((SOURCES as readonly string[]).includes(tagged)) return tagged as Source;
  if (!referrer) return 'direct';
  let host: string;
  try {
    host = new URL(referrer).hostname;
  } catch {
    return 'other';
  }
  if (host === ownHost) return 'internal';
  if (/(^|\.)(google|bing|duckduckgo|yahoo)\./.test(host)) return 'search';
  if (/(^|\.)(linkedin\.com|lnkd\.in)$/.test(host)) return 'linkedin';
  if (/(^|\.)(facebook\.com|fb\.me)$/.test(host)) return 'facebook';
  if (/(^|\.)instagram\.com$/.test(host)) return 'instagram';
  if (/(^|\.)(whatsapp\.com|wa\.me)$/.test(host)) return 'whatsapp';
  return 'other';
}

/** What is known about a signed-in business, used only to order what that business itself sees. */
export interface ReaderProfile {
  sectors: string[];
  state: string | null;
  interests: string[];
  markets: string[];
  follows: NewsTag[];
  /** The business's own answers, compared with any conditions a provider states. */
  facts?: AssistanceProfile;
}

const INTEREST_TOPICS: Record<string, string[]> = {
  equipment: ['equipment'],
  machinery: ['equipment'],
  working_capital: ['financing'],
  expansion: ['financing'],
  renovation: ['financing'],
  financing: ['financing'],
  grants: ['grants'],
  training: ['training'],
  events: ['trade_fairs'],
  export: ['export', 'international'],
  import_sourcing: ['sourcing', 'international'],
  digitalisation: ['ai_digital'],
  ai_adoption: ['ai_digital', 'ai_adoption'],
  marketing: [],
};

/** 'conditions': the profile does not conflict with the provider's stated conditions. 'check': an answer is missing. */
export type Reason = 'industry' | 'state' | 'interest' | 'market' | 'followed' | 'conditions' | 'check';

/**
 * Why an article may be useful to this business. This is relevance only: it never says the business is eligible for anything.
 * An article limited to other industries or states is not recommended, whatever else matches.
 */
export function relevanceReasons(a: Pick<NewsItem, 'category' | 'sectors' | 'states'> & { tags?: string[]; markets?: string[] }, p: ReaderProfile): Reason[] {
  if (a.sectors.length && p.sectors.length && !a.sectors.some((s) => p.sectors.includes(s))) return [];
  if (a.states.length && p.state && !a.states.includes(p.state)) return [];
  const topics: string[] = [a.category as NewsCategory, ...(a.tags ?? [])];
  const out: Reason[] = [];
  if (a.sectors.some((s) => p.sectors.includes(s))) out.push('industry');
  if (p.state && a.states.includes(p.state)) out.push('state');
  if (p.interests.some((i) => (INTEREST_TOPICS[i] ?? []).some((t) => topics.includes(t)))) out.push('interest');
  // Malaysia is every reader's home market, so only other markets say something.
  if ((a.markets ?? []).some((m) => m !== 'MY' && p.markets.includes(m))) out.push('market');
  if (p.follows.some((f) => topics.includes(f))) out.push('followed');
  return out;
}

/** An article with no industry, state or market limit is general business news and is always worth showing. */
export function isGeneral(a: Pick<NewsItem, 'sectors' | 'states'> & { markets?: string[] }): boolean {
  return !a.sectors.length && !a.states.length && !(a.markets ?? []).some((m) => m !== 'MY');
}

/** Today in Malaysia, as YYYY-MM-DD. */
export { todayMy };

/** The reader's own "useful / not relevant" answers. They only order or hide what that reader sees. */
export interface Feedback {
  hidden: ReadonlySet<string>;
  liked: ReadonlySet<string>;
}

/** Closed items are never recommended; they stay readable and are marked as closed. */
export function recommend<T extends Parameters<typeof relevanceReasons>[0] & { id?: string; deadline_on?: string | null; over?: boolean; conditions?: ConditionSet | null }>(items: T[], p: ReaderProfile, today = todayMy(), feedback?: Feedback): { item: T; reasons: Reason[] }[] {
  const score = (x: { item: T; reasons: Reason[] }) => x.reasons.filter((r) => r !== 'check').length + (feedback?.liked.has(x.item.category) ? 0.5 : 0);
  return items
    .filter((item) => !item.over && (!item.deadline_on || item.deadline_on >= today) && !(item.id && feedback?.hidden.has(item.id)))
    .flatMap((item) => {
      const reasons = relevanceReasons(item, p);
      if (item.conditions) {
        const a = assess({ sectors: item.sectors, states: item.states, conditions: item.conditions }, p.facts ?? {}, new Date(`${today}T12:00:00+08:00`));
        if (a.outcome === 'no_match') return [];
        reasons.push(a.outcome === 'match' ? 'conditions' : 'check');
      }
      return reasons.length || isGeneral(item) ? [{ item, reasons }] : [];
    })
    .sort((a, b) => score(b) - score(a));
}
