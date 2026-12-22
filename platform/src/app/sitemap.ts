import type { MetadataRoute } from 'next';
import { articlePath, siteOrigin } from '@/lib/insights';
import { listNews } from '@/server/services/news';
import { searchListings, PAGE_SIZE } from '@/server/services/directory';
import { getOptionalUser } from '@/server/session';

export const dynamic = 'force-dynamic';

/** Public pages that are meant to be found: the insights hub and every published article, once each. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = siteOrigin();
  const locales = ['en', 'ms', 'ta'];
  const hubs: MetadataRoute.Sitemap = locales.flatMap((l) => [
    { url: `${origin}/${l}`, changeFrequency: 'weekly' as const },
    { url: `${origin}/${l}/news`, changeFrequency: 'daily' as const },
    { url: `${origin}/${l}/directory`, changeFrequency: 'daily' as const },
    { url: `${origin}/${l}/membership`, changeFrequency: 'monthly' as const },
  ]);
  const { supabase } = await getOptionalUser();
  if (!supabase) return hubs;
  const articles: MetadataRoute.Sitemap = [];
  for (let page = 1; page <= 20; page++) {
    const r = await listNews(supabase, { limit: 50, page });
    if (!r.ok) break;
    articles.push(...r.data.items.map((n) => ({ url: `${origin}${articlePath(n)}` })));
    if (r.data.items.length < 50) break;
  }
  const detail: MetadataRoute.Sitemap = [];
  for (const locale of locales) {
    const seen = new Set<string>();
    // search_listings deliberately bounds offsets at 1,000. Keep sitemap
    // generation deterministic within that public window and never request a
    // clamped page that could repeat records.
    for (let page = 1; page <= Math.ceil(1000 / PAGE_SIZE); page++) {
      const r = await searchListings(supabase, { page });
      if (!r.ok) break;
      const fresh = r.data.items.filter((b) => !seen.has(b.slug));
      fresh.forEach((b) => seen.add(b.slug));
      detail.push(...fresh.map((b) => ({ url: `${origin}/${locale}/directory/${b.slug}` })));
      if (r.data.items.length === 0 || fresh.length === 0 || page * PAGE_SIZE >= Math.min(r.data.total, 1000)) break;
    }
  }
  return [...new Map([...hubs, ...detail, ...articles].map((x) => [x.url, x])).values()];
}
