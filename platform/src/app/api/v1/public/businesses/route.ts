import { siteOrigin } from '@/lib/insights';
import { listPublicBusinesses } from '@/server/public-businesses';

export const dynamic = 'force-dynamic';

/**
 * Read-only, anonymous preview of published directory businesses for the INOK landing page (fetched at its build time).
 * Allow-listed fields only (slug, name, category, location, review flag, approved logo and cover, profile address). GET only.
 * `?category=<slug>` filters; `limit` is capped at 8.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const category = params.get('category') ?? undefined;
  if (category !== undefined && !/^[a-z0-9-]{2,80}$/.test(category)) return Response.json({ error: 'invalid' }, { status: 400 });
  const raw = Number(params.get('limit'));
  const feed = await listPublicBusinesses(siteOrigin(), category, Number.isInteger(raw) && raw >= 1 ? raw : 8);
  if (!feed) return Response.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return Response.json(feed, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600', 'X-Robots-Tag': 'noindex' } });
}
