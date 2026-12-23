import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { getSupabasePublishableKey, getSupabaseUrl } from '@/lib/env';
import { catName } from '@/lib/category';
import { toPublicBusiness, type PublicBusiness, type RawListing } from '@/lib/public-business';
import { searchListings } from './services/directory';

/** Cookie-less anon client: the preview is identical for every visitor and only reads the published directory projection. */
const anon = () => createClient(getSupabaseUrl(), getSupabasePublishableKey(), { auth: { persistSession: false, autoRefreshToken: false } });

export interface PublicBusinessFeed {
  items: PublicBusiness[];
  categories: { slug: string; name: string; count: number }[];
}

/** At most eight published businesses, optionally in one category. Logo and cover come only from approved media (when that feature is present). */
export async function listPublicBusinesses(origin: string, category?: string, limit = 8, locale = 'en'): Promise<PublicBusinessFeed | null> {
  const db = anon();
  const res = await searchListings(db, { categories: category ? [category] : undefined, country: 'MY', limit: Math.min(Math.max(limit, 1), 8) });
  if (!res.ok) return null;
  const rows = res.data.items.slice(0, 8);
  const media = new Map<string, { logo?: string; banner?: string }>();
  if (rows.length) {
    const { data } = await db.rpc('get_listing_media', { p_slugs: rows.map((r) => r.slug) });
    if (Array.isArray(data)) for (const m of (data as { slug: string; kind: string; id: string }[]).filter((x): x is { slug: string; kind: 'logo' | 'banner'; id: string } => x.kind === 'logo' || x.kind === 'banner')) media.set(m.slug, { ...media.get(m.slug), [m.kind]: m.id });
  }
  return {
    items: rows.flatMap((r) => toPublicBusiness(r as unknown as RawListing, origin, media.get(r.slug), locale) ?? []),
    categories: res.data.categories.filter((c) => (c.n ?? 0) > 0).sort((a, b) => (b.n ?? 0) - (a.n ?? 0)).slice(0, 12).map((c) => ({ slug: c.slug, name: catName(locale, c), count: c.n ?? 0 })),
  };
}
