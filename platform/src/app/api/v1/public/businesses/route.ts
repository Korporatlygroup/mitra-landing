import { siteOrigin } from '@/lib/insights';
import { listPublicBusinesses } from '@/server/public-businesses';

export const dynamic = 'force-dynamic';

/** Browsers may read this feed only from the INOK landing site (and localhost outside production). Everyone else gets no CORS header. */
const LANDING = new Set((process.env.LANDING_ORIGINS ?? 'https://inok.my,https://www.inok.my').split(',').map((o) => o.trim()).filter(Boolean));
const allowed = (origin: string | null) => !!origin && (LANDING.has(origin) || (process.env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)));
const cors = (request: Request): Record<string, string> => {
  const origin = request.headers.get('origin');
  return { Vary: 'Origin', ...(allowed(origin) ? { 'Access-Control-Allow-Origin': origin! } : {}) };
};

export function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: { ...cors(request), 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
}

/**
 * Read-only, anonymous preview of published directory businesses for the INOK landing page, fetched by the visitor's browser at page load
 * (so a newly published business shows within the cache lifetime, without any landing rebuild). Allow-listed fields only (slug, name,
 * category, location, review flag, approved logo and cover, profile address). GET only. `category=<slug>` filters, `limit` is capped at 8,
 * `locale=en|ms|ta` picks the category names (the app's own translations). Cached at the edge for 5 minutes, then revalidated.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const category = params.get('category') ?? undefined;
  if (category !== undefined && !/^[a-z0-9-]{2,80}$/.test(category)) return Response.json({ error: 'invalid' }, { status: 400, headers: cors(request) });
  const raw = Number(params.get('limit'));
  const locale = ['ms', 'ta'].includes(params.get('locale') ?? '') ? params.get('locale')! : 'en';
  const feed = await listPublicBusinesses(siteOrigin(), category, Number.isInteger(raw) && raw >= 1 ? raw : 8, locale);
  if (!feed) return Response.json({ error: 'unavailable' }, { status: 503, headers: { ...cors(request), 'Cache-Control': 'no-store' } });
  return Response.json(feed, { headers: { ...cors(request), 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600', 'X-Robots-Tag': 'noindex' } });
}
