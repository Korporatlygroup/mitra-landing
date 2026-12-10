import type { NewsCategory, NewsItem, NewsTag } from '@/server/services/news';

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

export type Reason = 'industry' | 'state' | 'interest' | 'market' | 'followed';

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
export const todayMy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());

/** Closed items are never recommended; they stay readable and are marked as closed. */
export function recommend<T extends Parameters<typeof relevanceReasons>[0] & { deadline_on?: string | null }>(items: T[], p: ReaderProfile, today = todayMy()): { item: T; reasons: Reason[] }[] {
  return items
    .filter((item) => !item.deadline_on || item.deadline_on >= today)
    .map((item) => ({ item, reasons: relevanceReasons(item, p) }))
    .filter((x) => x.reasons.length || isGeneral(x.item))
    .sort((a, b) => b.reasons.length - a.reasons.length);
}
