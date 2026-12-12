import { BOARD_PAGE_SIZE, listBoardRequests, listBuyerRequests, listEnquiries, listSellerRequests, searchListings } from './services/directory';
import { listOrgProducts } from './services/biz-products';
import { listGovProgrammes } from './services/gov';
import { searchInsights } from './services/news';
import { searchCatalogue } from './services/p5-buyer';
import type { Db } from './services/result';
import type { Workspace } from './workspace';

export const SEARCH_GROUPS = ['businesses', 'own', 'products', 'requests', 'suppliers', 'programmes', 'articles'] as const;
export type SearchGroupKey = (typeof SEARCH_GROUPS)[number];
export interface SearchHit {
  href: string;
  title: string;
  /** Plain detail (place, agency, summary). */
  sub?: string | null;
  /** Key under uiNav.search.kind that says what the row is. */
  kind?: 'invited' | 'board' | 'mine' | 'enquiry' | 'supplierProducts';
}
export type SearchResults = Record<SearchGroupKey, SearchHit[]>;

const LIMIT = 6;
const lower = (s: string) => s.toLowerCase();

/**
 * Global search: composes the existing services with the signed-in person's own database client, so every row passes the same RPC and
 * row-level-security checks as the page it links to. It never filters for privacy itself and never uses the service key:
 * - businesses, products from India, programmes and articles come from the public RPCs, which return published records only;
 * - requests are the active organisation's own requests and invitations, plus open requests the database lets that business see;
 * - enquiries and own products belong to the active organisation.
 */
export async function globalSearch(db: Db, org: Workspace['org'], raw: string): Promise<SearchResults> {
  const q = raw.trim().slice(0, 80);
  const needle = lower(q);
  const out: SearchResults = { businesses: [], own: [], products: [], requests: [], suppliers: [], programmes: [], articles: [] };
  if (q.length < 2) return out;
  const has = (...hay: (string | null | undefined)[]) => hay.some((h) => lower(h ?? '').includes(needle));
  const biz = org?.type === 'business' ? org.id : null;
  const [listings, catalogue, programmes, articles, own, invited, board, mine, asSeller, asBuyer] = await Promise.all([
    searchListings(db, { q, limit: LIMIT }),
    searchCatalogue(db, { q, limit: 24 }),
    listGovProgrammes(db, { q, limit: LIMIT }),
    searchInsights(db, q, null),
    biz ? listOrgProducts(db, biz) : [],
    biz ? listSellerRequests(db, biz, 'all') : [],
    biz ? listBoardRequests(db, biz, {}) : null,
    org && org.type !== 'partner' ? listBuyerRequests(db, org.id) : [],
    biz ? listEnquiries(db, { sellerOrgId: biz }) : [],
    org && org.type !== 'partner' ? listEnquiries(db, { buyerOrgIds: [org.id] }) : [],
  ]);

  if (listings.ok) out.businesses = listings.data.items.map((l) => ({ href: `/directory/${l.slug}`, title: l.name, sub: l.headline ?? l.state }));
  if (catalogue.ok) {
    out.products = catalogue.data.items.slice(0, LIMIT).map((p) => ({ href: `/catalogue/${p.id}`, title: p.name, sub: p.supplier.name }));
    // Suppliers have no page of their own: the ones whose name matches, each opening its visible products.
    const named = new Map(catalogue.data.items.filter((p) => has(p.supplier.name)).map((p) => [p.supplier.id, p.supplier]));
    out.suppliers = [...named.values()].slice(0, LIMIT).map((s) => ({ href: `/catalogue?supplier=${s.id}`, title: s.name, sub: [s.state_city, s.country].filter(Boolean).join(', '), kind: 'supplierProducts' }));
  }
  if (programmes.ok) out.programmes = programmes.data.map((g) => ({ href: `/business-help/${g.slug}`, title: g.name, sub: g.agency_name }));
  if (articles.ok) out.articles = articles.data.slice(0, LIMIT).map((a) => ({ href: `/news/${a.slug}`, title: a.title, sub: a.summary }));
  out.own = own.filter((p) => has(p.name, p.description)).slice(0, LIMIT).map((p) => ({ href: `/orgs/${biz}/business/products`, title: p.name }));

  const requests = new Map<string, SearchHit>();
  for (const r of mine) if (has(r.title)) requests.set(r.id, { href: `/requests/${r.id}`, title: r.title ?? '', kind: 'mine' });
  for (const r of invited) if (has(r.title) && !requests.has(r.request_id)) requests.set(r.request_id, { href: `/orgs/${biz}/business/requests/${r.request_id}`, title: r.title ?? '', kind: 'invited' });
  if (board?.ok) for (const r of board.items.slice(0, BOARD_PAGE_SIZE)) if (has(r.title) && !requests.has(r.request_id)) requests.set(r.request_id, { href: `/orgs/${biz}/business/requests/${r.request_id}`, title: r.title, kind: 'board' });
  const enquiries = new Map([...asSeller, ...asBuyer].filter((e) => has(e.topic, e.opening_note)).map((e) => [e.id, { href: `/enquiries/${e.id}`, title: e.topic, kind: 'enquiry' as const }]));
  out.requests = [...requests.values(), ...enquiries.values()].slice(0, 12);
  return out;
}
