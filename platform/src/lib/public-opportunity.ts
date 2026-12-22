/**
 * The public preview of a published opportunity: pure helpers (no I/O). The shape below is the ONLY thing that ever leaves the
 * server for an anonymous visitor (landing page JSON, preview pages, sitemap). It is built field by field from the two anon-safe
 * database projections (gov_public_programme*, public_*_opportunit*); nothing is copied through wholesale.
 */
export const PUBLIC_TYPES = ['grant', 'financing', 'training', 'event', 'tender', 'resource', 'announcement', 'news', 'programme'] as const;
export type PublicOpportunityType = (typeof PUBLIC_TYPES)[number];

export interface PublicOpportunity {
  type: PublicOpportunityType;
  /** Locale-less path of the canonical page (the same address for every visitor). */
  path: string;
  title: string;
  provider: string | null;
  summary: string | null;
  /** ISO date (programmes, events) or ISO timestamp (tenders). */
  closesOn: string | null;
  startsOn: string | null;
  location: string | null;
  /** Programmes only: what the provider says, downgraded to null when the last check is stale. */
  status: 'open' | 'upcoming' | null;
  /** News only: the article's own editorial cover (a path in the public insight-covers bucket) and its alt text. Never a programme or event photo. */
  cover?: { path: string; alt: string } | null;
  /** A published, verified amount in MYR (programmes only). Absent when none is published. */
  funding?: { min: number | null; max: number | null } | null;
  /** Programmes only: short hash of the full published description, so a reviewed punchline is used only while that text is unchanged. */
  descHash?: string;
}

/** What a visitor is told about timing. `unconfirmed` is the honest default: nothing is called open unless the provider said so. */
export type OpportunityState = 'active' | 'upcoming' | 'unconfirmed' | 'published';

export function opportunityState(i: Pick<PublicOpportunity, 'type' | 'status' | 'startsOn' | 'closesOn'>, now: Date = new Date()): OpportunityState {
  const day = now.toISOString().slice(0, 10);
  if (i.type === 'event') return !i.startsOn ? 'unconfirmed' : i.startsOn.slice(0, 10) > day ? 'upcoming' : 'active';
  if (i.type === 'tender') return i.closesOn ? 'active' : 'unconfirmed';
  if (i.type === 'resource' || i.type === 'announcement' || i.type === 'news') return 'published';
  return i.status === 'open' ? 'active' : i.status === 'upcoming' ? 'upcoming' : 'unconfirmed';
}

/** Whole days from today (Malaysia calendar day) to a date or timestamp; negative once past. */
export function daysLeft(value: string | null, now: Date = new Date()): number | null {
  if (!value) return null;
  const mine = (d: Date) => new Date(d.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
  const a = Date.parse(mine(now)), b = Date.parse(value.length === 10 ? value : mine(new Date(value)));
  return Number.isNaN(b) ? null : Math.round((b - a) / 86_400_000);
}

export const HUB_PAGE_SIZE = 9;

/** Categories that really have records, in a fixed order, with counts. Empty categories are never offered. */
export function categoryCounts(items: PublicOpportunity[]): { type: PublicOpportunityType; count: number }[] {
  return PUBLIC_TYPES.map((type) => ({ type, count: items.filter((i) => i.type === type).length })).filter((c) => c.count > 0);
}

export function searchItems(items: PublicOpportunity[], q: string): PublicOpportunity[] {
  const needle = q.trim().toLowerCase().slice(0, 80);
  return needle ? items.filter((i) => `${i.title} ${i.provider ?? ''} ${i.summary ?? ''}`.toLowerCase().includes(needle)) : items;
}

/** The hub order: soonest deadline or event date first, then news and undated items by title. */
export const sortByDeadline = (items: PublicOpportunity[]) => [...items].sort(byDeadline);

/** Same type first, then soonest; never the item itself. */
export function related(item: PublicOpportunity, all: PublicOpportunity[], limit = 3): PublicOpportunity[] {
  const others = all.filter((i) => i.path !== item.path);
  return [...others.filter((i) => i.type === item.type), ...others.filter((i) => i.type !== item.type)].slice(0, limit);
}

export const PUBLIC_ID = /^[A-Za-z0-9._-]{1,160}$/;
export const PUBLIC_SLUG = /^[a-z0-9-]{3,120}$/;
export const OPPORTUNITY_KINDS = ['event', 'tender', 'resource', 'announcement'] as const;
export type OpportunityKind = (typeof OPPORTUNITY_KINDS)[number];

/** Plain text, collapsed whitespace, cut at a word boundary. Markup characters are dropped, never rendered. */
export function snippet(text: string | null | undefined, max: number): string | null {
  const clean = (text ?? '').replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, '')}…`;
}

export const programmeType = (fundingType: string | null): PublicOpportunityType =>
  fundingType === 'grant' || fundingType === 'subsidy' ? 'grant' : fundingType === 'financing' ? 'financing' : fundingType === 'training' ? 'training' : 'programme';

export const opportunityPath = (kind: 'programme', slug: string) => `/business-help/${slug}`;

/** Soonest closing first, undated last; then title, so the order is stable. */
const byDeadline = (a: PublicOpportunity, b: PublicOpportunity) => {
  const ka = a.closesOn ?? a.startsOn ?? '9999';
  const kb = b.closesOn ?? b.startsOn ?? '9999';
  return ka === kb ? a.title.localeCompare(b.title) : ka < kb ? -1 : 1;
};

/** One of each type first (so the landing page shows a spread, not six grants), then the rest by deadline. */
export function balance(items: PublicOpportunity[], limit: number): PublicOpportunity[] {
  const groups = new Map<PublicOpportunityType, PublicOpportunity[]>();
  for (const type of PUBLIC_TYPES) groups.set(type, items.filter((i) => i.type === type).sort(byDeadline));
  const out: PublicOpportunity[] = [];
  for (let round = 0; out.length < limit && round < items.length; round++) {
    for (const type of PUBLIC_TYPES) {
      const next = groups.get(type)?.[round];
      if (next && out.length < limit) out.push(next);
    }
  }
  return out;
}
