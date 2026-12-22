import type { MetadataRoute } from 'next';
import { siteOrigin } from '@/lib/insights';

/** Private areas are kept out of search (their pages also carry noindex). */
export default function robots(): MetadataRoute.Robots {
  const areas = ['account', 'admin', 'orgs', 'enquiries', 'orders', 'deals', 'notifications', 'invite', 'mfa', 'reset-password', 'business-help/find', 'business-help/saved', 'business-help/settings', 'settings'];
  return {
    rules: [
      { userAgent: ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot'], allow: '/', disallow: ['/api/', '/auth/', ...['en', 'ms', 'ta'].flatMap((l) => areas.map((a) => `/${l}/${a}`))] },
      { userAgent: '*', allow: '/', disallow: ['/api/', '/auth/', ...['en', 'ms', 'ta'].flatMap((l) => areas.map((a) => `/${l}/${a}`))] },
    ],
    sitemap: `${siteOrigin()}/sitemap.xml`,
  };
}
