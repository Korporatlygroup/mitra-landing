import type { MetadataRoute } from 'next';
import { articlePath, siteOrigin } from '@/lib/insights';
import { listNews } from '@/server/services/news';
import { getOptionalUser } from '@/server/session';

export const dynamic = 'force-dynamic';

/** Public pages that are meant to be found: the insights hub and every published article, once each. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = siteOrigin();
  const hubs: MetadataRoute.Sitemap = ['en', 'ms', 'ta'].map((l) => ({ url: `${origin}/${l}/news`, changeFrequency: 'daily' }));
  const { supabase } = await getOptionalUser();
  if (!supabase) return hubs;
  const articles: MetadataRoute.Sitemap = [];
  for (let page = 1; page <= 20; page++) {
    const r = await listNews(supabase, { limit: 50, page });
    if (!r.ok) break;
    articles.push(...r.data.items.map((n) => ({ url: `${origin}${articlePath(n)}`, lastModified: n.published_at })));
    if (r.data.items.length < 50) break;
  }
  return [...hubs, ...articles];
}
