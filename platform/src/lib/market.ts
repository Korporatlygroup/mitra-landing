import { MY_STATES } from './my-states';

/**
 * The public marketplace: types shared by the server and the browser, the honest price states, and the filters that live in the URL
 * (?q= &category= (repeatable) &state= &kind= &price= &availability= &sort= &page=). Anything malformed is dropped, never an error page.
 */
export const MARKET_PAGE_SIZE = 12;
export const MARKET_KINDS = ['product', 'service'] as const;
export const MARKET_PRICES = ['fixed', 'from', 'quote'] as const;
export const MARKET_AVAILABILITY = ['available', 'made_to_order', 'limited'] as const;
export const MARKET_SORTS = ['new', 'price_asc', 'price_desc', 'name'] as const;
export type MarketKind = (typeof MARKET_KINDS)[number];
export type MarketPrice = (typeof MARKET_PRICES)[number];
export type MarketAvailability = (typeof MARKET_AVAILABILITY)[number];
export type MarketSort = (typeof MARKET_SORTS)[number];
export type PriceState = MarketPrice;

export interface PriceFields {
  price_cents: number | null;
  price_from?: boolean;
  ask_for_quote?: boolean;
}

/** fixed: "RM 25.00"; from: "From RM 25.00"; quote: no number at all. A price is never invented. */
export function priceState(p: PriceFields): PriceState {
  if (p.ask_for_quote || p.price_cents === null || p.price_cents === undefined) return 'quote';
  return p.price_from ? 'from' : 'fixed';
}

export interface MarketSupplier {
  slug: string;
  name: string;
  state: string | null;
  district: string | null;
  country?: string | null;
  verified: boolean;
  /** Media id of the approved logo, if any. */
  logo: string | null;
}

export interface MarketCard {
  id: string;
  kind: 'product' | 'service' | 'project';
  name: string;
  summary: string;
  price_cents: number | null;
  price_from: boolean;
  ask_for_quote: boolean;
  unit: string | null;
  min_order: number | null;
  availability: MarketAvailability | null;
  lead_time_days: number | null;
  halal_status: 'halal' | 'non_halal' | null;
  category: { slug: string; name_en: string; name_ms?: string | null; name_ta: string; group_slug?: string; icon?: string } | null;
  category_other: string | null;
  cover: string | null;
  cover_alt: string | null;
  media_count: number;
  supplier: MarketSupplier;
}

export interface MarketMedia {
  id: string;
  alt: string | null;
  cover: boolean;
}

export interface MarketDetail extends MarketCard {
  description: string | null;
  specs: { label: string; value: string }[];
  delivery_note: string | null;
  updated_at: string;
  media: MarketMedia[];
  supplier_detail: { headline: string | null; accepting_requests: boolean; serves_nationwide: boolean };
  related: MarketCard[];
}

export interface MarketFilters {
  q?: string;
  categories: string[];
  state?: string;
  kind?: MarketKind;
  price?: MarketPrice;
  availability?: MarketAvailability;
  sort?: Exclude<MarketSort, 'new'>;
  page: number;
}

const SLUG = /^[a-z0-9-]{2,40}$/;
const pick = <T extends string>(list: readonly T[], v: string): T | undefined => (list as readonly string[]).includes(v) ? (v as T) : undefined;

export function parseMarketFilters(sp: Record<string, string | string[] | undefined>): MarketFilters {
  const list = (k: string) => (sp[k] === undefined ? [] : Array.isArray(sp[k]) ? (sp[k] as string[]) : [sp[k] as string]);
  const one = (k: string) => list(k)[0]?.trim() ?? '';
  const page = Number(one('page'));
  const sort = pick(MARKET_SORTS, one('sort'));
  const state = one('state');
  return {
    q: one('q').slice(0, 80) || undefined,
    categories: [...new Set(list('category').filter((c) => SLUG.test(c)))].slice(0, 20),
    state: (MY_STATES as readonly string[]).includes(state) ? state : undefined,
    kind: pick(MARKET_KINDS, one('kind')),
    price: pick(MARKET_PRICES, one('price')),
    availability: pick(MARKET_AVAILABILITY, one('availability')),
    sort: sort && sort !== 'new' ? sort : undefined,
    page: Number.isInteger(page) && page >= 1 && page <= 80 ? page : 1,
  };
}

export function marketQuery(f: Partial<MarketFilters>): string {
  const sp = new URLSearchParams();
  if (f.q) sp.set('q', f.q);
  for (const c of f.categories ?? []) sp.append('category', c);
  if (f.state) sp.set('state', f.state);
  if (f.kind) sp.set('kind', f.kind);
  if (f.price) sp.set('price', f.price);
  if (f.availability) sp.set('availability', f.availability);
  if (f.sort) sp.set('sort', f.sort);
  if (f.page && f.page > 1) sp.set('page', String(f.page));
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/** "RM 1,234.50": the same Malaysian-ringgit format on every surface. */
export function ringgit(cents: number, locale: string): string {
  return `RM ${new Intl.NumberFormat(locale === 'ta' ? 'en-MY' : locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100)}`;
}

type Tr = (key: string, values?: Record<string, string | number>) => string;

/**
 * The price as a buyer reads it: "RM 25.00" (fixed), "From RM 25.00" (starting price) or "Request quotation" (no number at all).
 * `tm` translates inside `mkt`, `tu` inside `biz2.products` (the unit names).
 */
export function priceLabel(p: PriceFields & { unit?: string | null }, locale: string, tm: Tr, tu: Tr): { state: PriceState; text: string; amount: string | null; unit: string | null } {
  const state = priceState(p);
  if (state === 'quote') return { state, text: tm('price.quote'), amount: null, unit: null };
  const amount = ringgit(p.price_cents as number, locale);
  const unit = p.unit ? tu(unitKey(p.unit)) : null;
  const base = state === 'from' ? tm('price.from', { amount }) : amount;
  return { state, text: unit ? tm('price.per', { price: base, unit }) : base, amount, unit };
}

/** "Unit" keys of biz_products.unit map to message keys biz2.products.u<Unit>. */
export const unitKey = (unit: string) => `u${unit[0]!.toUpperCase()}${unit.slice(1)}`;

/** Photos per item and the crop/size rules shared by the uploader and the routes. */
export const MAX_PRODUCT_PHOTOS = 8;
export const MAX_SPECS = 12;
