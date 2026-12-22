import 'server-only';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { getSupabasePublishableKey, getSupabaseUrl } from '@/lib/env';
import { balance, opportunityPath, programmeType, PUBLIC_ID, PUBLIC_SLUG, snippet, type OpportunityKind, type PublicOpportunity } from '@/lib/public-opportunity';
import { getPublicGovProgramme, listPublicGovProgrammes, type PublicGovProgramme } from './services/gov';
import { listNews, type NewsItem } from './services/news';
import { failFrom, ok, type Result } from './services/result';

/**
 * Cookie-less client: always the `anon` role, whatever cookies the visitor sends. The public preview must be identical for everyone,
 * so it never reads a session. Only the two allow-listed projections (migration 295 and 299) are called.
 */
const anon = () => createClient(getSupabaseUrl(), getSupabasePublishableKey(), { auth: { persistSession: false, autoRefreshToken: false } });

type OppRow = {
  kind: OpportunityKind; external_id: string; title: string; provider: string | null; summary: string | null; country: string | null; area: string | null;
  starts_on: string | null; ends_on: string | null; closes_at: string | null; venue: string | null; published_on: string | null; reviewed_at: string | null;
};

/** First 16 hex of sha256 over the whitespace-normalised published description (same normalisation as `snippet`). */
const hashText = (t: string | null) => createHash('sha256').update((t ?? '').replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 16);

const today = () => new Date().toISOString().slice(0, 10);

/** A programme row, or null when it must not be previewed (closed, or the provider says closed). */
export function fromProgramme(p: PublicGovProgramme): PublicOpportunity | null {
  if (!PUBLIC_SLUG.test(p.slug) || !p.name) return null;
  if (p.application_status === 'closed' || (p.closes_on && p.closes_on < today())) return null;
  return {
    type: programmeType(p.funding_type), path: opportunityPath('programme', p.slug), title: snippet(p.name, 160) ?? p.slug, provider: snippet(p.agency_name, 120),
    summary: snippet(p.description, 200), descHash: hashText(p.description), closesOn: p.closes_on, startsOn: p.opens_on, location: p.states.length === 1 ? snippet(p.states[0], 60) : null,
    status: p.application_status === 'open' || p.application_status === 'upcoming' ? p.application_status : null,
  };
}

export function fromOpportunity(r: OppRow): PublicOpportunity | null {
  if (!PUBLIC_ID.test(r.external_id) || !r.title) return null;
  return {
    type: r.kind, path: `/business-help/opportunities/${r.kind}/${r.external_id}`, title: snippet(r.title, 160) ?? r.external_id, provider: snippet(r.provider, 120),
    summary: snippet(r.summary, 200), closesOn: r.closes_at, startsOn: r.starts_on ?? r.published_on,
    location: snippet([r.venue, r.area, r.country].filter(Boolean).join(', '), 80), status: null,
  };
}

/** A public article as a card. Articles tied to a programme are left out (their gate lives on the article page). */
export function fromNews(n: NewsItem): PublicOpportunity | null {
  if (!n.slug || !n.title || (n.programmes?.length ?? 0) > 0 || !PUBLIC_SLUG.test(n.slug)) return null;
  return {
    type: 'news', path: `/news/${n.slug}`, title: snippet(n.title, 160) ?? n.slug, provider: snippet(n.publisher ?? null, 120), summary: snippet(n.summary, 200),
    closesOn: null, startsOn: (n.source_published_on ?? n.published_at ?? '').slice(0, 10) || null, location: null, status: null,
    cover: n.cover_path ? { path: n.cover_path, alt: '' } : null,
  };
}

/** Everything the public hub shows: programmes, reviewed records and the latest public articles. */
export async function listPublicHub(): Promise<Result<PublicOpportunity[]>> {
  const [base, news] = await Promise.all([listPublicOpportunities(200), listNews(anon(), { limit: 12 })]);
  if (!base.ok) return base;
  return ok([...base.data, ...(news.ok ? news.data.items.flatMap((n) => fromNews(n) ?? []) : [])]);
}

/** Adds the published, verified funding amount to programme items (one call). Nothing is added when none is published. */
async function withFunding<T extends PublicOpportunity>(items: T[]): Promise<T[]> {
  const slug = (i: T) => (/^\/business-help\/(?!opportunities\/)([a-z0-9-]{3,120})$/.exec(i.path) ?? [])[1];
  const slugs = items.flatMap((i) => slug(i) ?? []).slice(0, 100);
  if (!slugs.length) return items;
  const { data, error } = await anon().rpc('public_programme_funding', { p_slugs: slugs });
  if (error || !Array.isArray(data)) return items;
  const by = new Map((data as { slug: string; amount_min: string | number | null; amount_max: string | number | null; currency: string }[]).filter((r) => r.currency === 'MYR').map((r) => [r.slug, r]));
  const n = (v: string | number | null) => (v === null || v === undefined || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Number(v));
  return items.map((i) => {
    const r = by.get(slug(i) ?? '');
    const min = r ? n(r.amount_min) : null, max = r ? n(r.amount_max) : null;
    return min === null && max === null ? i : { ...i, funding: { min, max } };
  });
}

/** Published programmes plus reviewed events, tenders, resources and announcements, as previews. Failures degrade to what loaded. */
export async function listPublicOpportunities(limit: number): Promise<Result<PublicOpportunity[]>> {
  const db = anon();
  const [prog, opps] = await Promise.all([listPublicGovProgrammes(db, { limit: 100 }), db.rpc('public_list_opportunities', { p_kind: null, p_limit: 50 })]);
  if (!prog.ok && opps.error) return failFrom(opps.error);
  const items = [
    ...(prog.ok ? prog.data.flatMap((p) => fromProgramme(p) ?? []) : []),
    ...(((opps.data ?? []) as OppRow[]).flatMap((r) => fromOpportunity(r) ?? [])),
  ];
  return ok(await withFunding(balance(items, Math.max(1, Math.min(limit, 200)))));
}

/** The preview of one programme, from its slug. */
export async function getPublicProgrammePreview(slug: string): Promise<(PublicOpportunity & { agencyDomain: string | null; verifiedAt: string | null }) | null> {
  if (!PUBLIC_SLUG.test(slug)) return null;
  const r = await getPublicGovProgramme(anon(), slug);
  const row = r.ok ? r.data[0] : undefined;
  const base = row ? fromProgramme(row) : null;
  const item = base ? (await withFunding([base]))[0]! : null;
  return row && item ? { ...item, summary: snippet(row.description, 600), agencyDomain: row.agency_domain, verifiedAt: row.last_verified_at } : null;
}

/** The preview of one reviewed event, tender, resource or announcement. */
export async function getPublicOpportunityPreview(kind: string, id: string): Promise<PublicOpportunity | null> {
  if (!(['event', 'tender', 'resource', 'announcement'] as string[]).includes(kind) || !PUBLIC_ID.test(id)) return null;
  const { data, error } = await anon().rpc('public_get_opportunity', { p_kind: kind, p_id: id });
  const row = (data as OppRow[] | null)?.[0];
  if (error || !row) return null;
  const item = fromOpportunity(row);
  return item ? { ...item, summary: snippet(row.summary, 400) } : null;
}

/**
 * The strip on the landing page and Business help: up to `limit` published opportunities that carry a verified, published funding amount,
 * mixed across types. Opportunities without an amount are skipped (never padded, never "to be confirmed"); fewer are returned when fewer qualify.
 */
export async function listFundedOpportunities(limit: number): Promise<Result<PublicOpportunity[]>> {
  const res = await listPublicOpportunities(200);
  if (!res.ok) return res;
  const funded = res.data.filter((i) => i.funding && (i.funding.max ?? i.funding.min) !== null);
  return ok(balance(funded, Math.max(1, Math.min(limit, 12))));
}
