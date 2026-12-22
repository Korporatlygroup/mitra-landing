import type { MetadataRoute } from 'next';
import { LOCALES } from '@/i18n/locales';
import { articlePath, siteOrigin } from '@/lib/insights';
import { listNews } from '@/server/services/news';
import { searchListings, PAGE_SIZE } from '@/server/services/directory';
import { listPublicOpportunities } from '@/server/public-opportunities';
import { getOptionalUser } from '@/server/session';

export const dynamic = 'force-dynamic';

/** Public pages that are meant to be found: the insights hub and every published article, once each. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = siteOrigin();
  const locales = LOCALES;
  const hubs: MetadataRoute.Sitemap = locales.flatMap((l) => [
    { url: `${origin}/${l}`, changeFrequency: 'weekly' as const },
    { url: `${origin}/${l}/news`, changeFrequency: 'daily' as const },
    { url: `${origin}/${l}/directory`, changeFrequency: 'daily' as const },
    { url: `${origin}/${l}/opportunities`, changeFrequency: 'daily' as const },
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
  // Preview pages of published opportunities (approved public fields only). One address per language (canonical, with language alternates); the full detail behind it needs an account.
  const previews: MetadataRoute.Sitemap = [];
  try {
    const r = await listPublicOpportunities(200);
    if (r.ok) previews.push(...locales.flatMap((l) => r.data.map((o) => ({ url: `${origin}/${l}${o.path}`, changeFrequency: 'weekly' as const }))));
  } catch {
    // A failed preview read must never take the whole sitemap down.
  }
  return [...new Map([...hubs, ...detail, ...articles, ...previews].map((x) => [x.url, x])).values()];
}
