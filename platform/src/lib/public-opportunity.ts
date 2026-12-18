/**
 * The public preview of a published opportunity: pure helpers (no I/O). The shape below is the ONLY thing that ever leaves the
 * server for an anonymous visitor (landing page JSON, preview pages, sitemap). It is built field by field from the two anon-safe
 * database projections (gov_public_programme*, public_*_opportunit*); nothing is copied through wholesale.
 */
export const PUBLIC_TYPES = ['grant', 'financing', 'training', 'event', 'tender', 'resource', 'announcement', 'programme'] as const;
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
