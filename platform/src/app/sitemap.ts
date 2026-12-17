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
    { url: `${origin}/${l}/news`, changeFrequency: 'daily' as const },
    { url: `${origin}/${l}/directory`, changeFrequency: 'daily' as const },
  ]);
  const { supabase } = await getOptionalUser();
  if (!supabase) return hubs;
  const articles: MetadataRoute.Sitemap = [];
  for (let page = 1; page <= 20; page++) {
    const r = await listNews(supabase, { limit: 50, page });
    if (!r.ok) break;
    articles.push(...r.data.items.map((n) => ({ url: `${origin}${articlePath(n)}`, lastModified: n.published_at })));
    if (r.data.items.length < 50) break;
  }
  const detail: MetadataRoute.Sitemap = [];
  for (const locale of locales) {
    for (let page = 1; ; page++) {
      const r = await searchListings(supabase, { page });
      if (!r.ok) break;
      detail.push(...r.data.items.map((b) => ({ url: `${origin}/${locale}/directory/${b.slug}`, lastModified: b.published_at ?? undefined })));
      if (r.data.items.length === 0 || page * PAGE_SIZE >= r.data.total) break;
    }
  }
  return [...new Map([...hubs, ...detail, ...articles].map((x) => [x.url, x])).values()];
}
