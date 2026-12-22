import type { CategoryRow } from '@/lib/category-ui';

/** The only fields the public landing page may receive about a business. No contacts, no addresses, no documents, no owner data. */
export interface PublicBusiness {
  slug: string;
  name: string;
  category: string | null;
  location: string | null;
  /** True only when INOK has decided at least one submitted claim; this is not government certification. */
  reviewed: boolean;
  logo_url: string | null;
  cover_url: string | null;
  url: string;
}

const SLUG = /^[a-z0-9][a-z0-9-]{1,118}$/;
const UUID = /^[0-9a-f-]{36}$/;
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null);

export interface RawListing {
  slug?: unknown; name?: unknown; category?: Partial<CategoryRow> | null; category_other?: unknown;
  state?: unknown; district?: unknown; country?: unknown; region?: unknown; reviewed?: unknown;
}

export function toPublicBusiness(raw: RawListing, origin: string, media: { logo?: string; banner?: string } = {}): PublicBusiness | null {
  const slug = text(raw.slug, 120);
  const name = text(raw.name, 120);
  if (!slug || !name || !SLUG.test(slug)) return null;
  const abroad = typeof raw.country === 'string' && raw.country !== 'MY';
  const location = abroad ? text(raw.region, 60) : [text(raw.district, 60), text(raw.state, 60)].filter(Boolean).join(', ') || null;
  const reviewed = Array.isArray(raw.reviewed) && raw.reviewed.some((c) => !!(c as { decided_at?: unknown })?.decided_at);
  const img = (id?: string) => (id && UUID.test(id) ? `${origin}/api/v1/listing-media/${id}` : null);
  return { slug, name, category: text(raw.category?.name_en, 80), location, reviewed, logo_url: img(media.logo), cover_url: img(media.banner), url: `${origin}/en/directory/${slug}` };
}
