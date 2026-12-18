/**
 * One list for every opportunity type on the Government Assistance pages. Programmes (grants, financing, training) come from the
 * published programme catalogue; events, tenders, resources and announcements from the reviewed-research projection. This module
 * only normalises, filters and sorts what those sources publish: it invents no value, score or status.
 */
import { daysUntil, publicStatus, CLOSING_SOON_DAYS, type PublicStatus } from './gov-status';
import type { GovProgrammeRow } from '@/server/services/gov';
import type { MatchLabel } from './gov-matching';
import type { OpportunityKind } from '@/components/shared/opportunity/OpportunityCard';

export interface ReviewedRow {
  kind: 'event' | 'tender' | 'resource' | 'announcement';
  external_id: string;
  title: string;
  provider: string | null;
  summary: string | null;
  country: string | null;
  area: string | null;
  starts_on: string | null;
  ends_on: string | null;
  closes_at: string | null;
  sectors: string[];
  venue: string | null;
  calendar_state: string | null;
  published_on: string | null;
}

export interface Opportunity {
  key: string;
  kind: OpportunityKind;
  /** Address without the locale. */
  href: string;
  title: string;
  provider: string | null;
  summary: string | null;
  status: PublicStatus | null;
  /** YYYY-MM-DD, the date applications or bids close. */
  closesOn: string | null;
  closesAt: string | null;
  startsOn: string | null;
  endsOn: string | null;
  publishedOn: string | null;
  venue: string | null;
  area: string | null;
  country: string | null;
  sectors: string[];
  states: string[];
  amountMax: number | null;
  /** Sells or meets abroad: an export-type programme, or an event or tender outside Malaysia. */
  international: boolean;
  /** Date used by "newest": when it was published or last confirmed. */
  freshness: string | null;
  programme: GovProgrammeRow | null;
}

export const programmeKind = (p: Pick<GovProgrammeRow, 'funding_type' | 'attrs'>): OpportunityKind => {
  if (p.funding_type === 'financing') return 'financing';
  if (p.funding_type === 'training') return 'training';
  if (p.funding_type === 'grant' || p.funding_type === 'subsidy') return 'grant';
  return 'resource';
};

const num = (v: string | null | undefined) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const EXPORT_TYPES = ['export', 'trade_fair', 'sourcing'];

export function fromProgramme(p: GovProgrammeRow, today = new Date()): Opportunity {
  return {
    key: p.id,
    kind: programmeKind(p),
    href: `/business-help/${p.slug}`,
    title: p.name,
    provider: p.agency_name,
    summary: p.summary,
    status: publicStatus({ publication_state: 'published', verification_status: p.verification_status, application_status: p.application_status, closes_on: p.closes_on, is_stale: p.is_stale }, today),
    closesOn: p.closes_on,
    closesAt: null,
    startsOn: p.opens_on,
    endsOn: null,
    publishedOn: null,
    venue: null,
    area: null,
    country: null,
    sectors: p.sectors ?? [],
    states: p.states ?? [],
    amountMax: num(p.amount_max),
    international: (p.attrs?.funding_purposes ?? []).includes('export') || EXPORT_TYPES.includes(p.attrs?.opportunity_type ?? ''),
    freshness: p.last_verified_at ?? p.last_checked_at,
    programme: p,
  };
}

/** The calendar day in Malaysia, where the closing times are published. */
export const myDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(iso));

export function fromReviewed(r: ReviewedRow, today = new Date()): Opportunity {
  const day = today.toISOString().slice(0, 10);
  const closesOn = r.closes_at ? myDay(r.closes_at) : null;
  let status: PublicStatus | null = null;
  if (r.kind === 'event' && r.starts_on) status = r.starts_on > day ? 'upcoming' : 'open';
  if (r.kind === 'tender' && closesOn) {
    const left = daysUntil(closesOn, today);
    status = left === null ? 'closed' : left <= CLOSING_SOON_DAYS ? 'closing_soon' : 'open';
  }
  return {
    key: `${r.kind}:${r.external_id}`,
    kind: r.kind,
    href: `/business-help/opportunities/${encodeURIComponent(r.kind)}/${encodeURIComponent(r.external_id)}`,
    title: r.title,
    provider: r.provider,
    summary: r.summary,
    status,
    closesOn,
    closesAt: r.closes_at,
    startsOn: r.starts_on,
    endsOn: r.ends_on,
    publishedOn: r.published_on,
    venue: r.venue,
    area: r.area,
    country: r.country,
    sectors: r.sectors ?? [],
    states: [],
    amountMax: null,
    international: Boolean(r.country && r.country !== 'MY'),
    freshness: r.published_on,
    programme: null,
  };
}

export const CATEGORY_KEYS = ['all', 'grant', 'financing', 'training', 'event', 'international', 'tender', 'resource', 'announcement'] as const;
export type CategoryKey = (typeof CATEGORY_KEYS)[number];

export const inCategory = (o: Opportunity, cat: CategoryKey) => (cat === 'all' ? true : cat === 'international' ? o.international : o.kind === cat);

export const FUNDING_BANDS = ['upto50k', 'upto250k', 'over250k'] as const;
export type FundingBand = (typeof FUNDING_BANDS)[number];

export interface Filters {
  q?: string;
  industry?: string;
  state?: string;
  country?: string;
  status?: string;
  provider?: string;
  /** Closing within this many days. */
  within?: number;
  funding?: string;
}

const inBand = (max: number | null, band: string) =>
  max !== null && (band === 'upto50k' ? max <= 50_000 : band === 'upto250k' ? max > 50_000 && max <= 250_000 : max > 250_000);

export function matchesFilters(o: Opportunity, f: Filters, today = new Date()): boolean {
  if (f.q) {
    const hay = [o.title, o.provider, o.summary, o.area, o.venue, ...o.sectors, ...(o.programme?.attrs?.funding_purposes ?? [])].filter(Boolean).join(' ').toLowerCase().replace(/_/g, ' ');
    if (!f.q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w))) return false;
  }
  // A programme with no industry or state limit stays visible under every industry or state.
  if (f.industry && o.sectors.length > 0 && !o.sectors.some((s) => s === f.industry || f.industry!.startsWith(`${s.toLowerCase()}-`) || f.industry!.endsWith(`-${s.toLowerCase()}`))) return false;
  if (f.state) {
    if (o.programme ? o.states.length > 0 && !o.states.includes(f.state) : o.area?.toLowerCase() !== f.state.toLowerCase()) return false;
  }
  if (f.country && o.country !== f.country) return false;
  if (f.status && o.status !== f.status) return false;
  if (f.provider && o.provider !== f.provider) return false;
  if (f.within) {
    const left = daysUntil(o.closesOn, today);
    if (left === null || left > f.within) return false;
  }
  if (f.funding && !inBand(o.amountMax, f.funding)) return false;
  return true;
}

export const SORTS = ['closing', 'newest', 'funding', 'name'] as const;
export type Sort = (typeof SORTS)[number];

/** Closed items always go last. "closing": soonest date first, undated after. */
export function sortOpportunities<T extends Opportunity>(items: T[], sort: Sort): T[] {
  const byName = (a: T, b: T) => a.title.localeCompare(b.title);
  const closed = (o: T) => (o.status === 'closed' ? 1 : 0);
  const date = (o: T) => o.closesOn ?? (o.kind === 'event' ? o.startsOn : null) ?? '9999-12-31';
  return [...items].sort((a, b) => {
    if (sort === 'name') return byName(a, b);
    if (sort === 'newest') return (b.freshness ?? '').localeCompare(a.freshness ?? '') || byName(a, b);
    if (sort === 'funding') return (b.amountMax ?? -1) - (a.amountMax ?? -1) || byName(a, b);
    return closed(a) - closed(b) || date(a).localeCompare(date(b)) || byName(a, b);
  });
}

export const PAGE_SIZE = 12;

export function paginate<T>(items: T[], page: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { page: current, pages, items: items.slice((current - 1) * size, current * size) };
}

/** The three words the matching pages use, mapped from the existing decision labels. Other labels keep their own wording. */
export function matchStatus(label: MatchLabel): 'suitable' | 'info' | 'unmet' | null {
  if (label === 'potential_match') return 'suitable';
  if (label === 'known_requirement_not_met') return 'unmet';
  if (label === 'more_information_needed' || label === 'requirements_not_documented' || label === 'unconfirmed_programme') return 'info';
  return null;
}
