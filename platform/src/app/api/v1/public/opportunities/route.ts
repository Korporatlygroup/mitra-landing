import { punchline, punchlines } from '@/lib/punchline';
import { siteOrigin } from '@/lib/insights';
import { listFundedOpportunities, listPublicOpportunities } from '@/server/public-opportunities';

export const dynamic = 'force-dynamic';

// The landing site refreshes its strip from this feed in the browser: allow it (and only it) to read the anonymous feed.
const ALLOWED_ORIGINS = new Set(['https://inok.my', 'https://www.inok.my']);
const cors = (request: Request): Record<string, string> => {
  const origin = request.headers.get('origin');
  return origin && ALLOWED_ORIGINS.has(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : { Vary: 'Origin' };
};

/**
 * Read-only, anonymous list of preview cards for the INOK landing page (fetched at its build time) and any other public surface.
 * Allow-listed fields only: title, provider, a short summary, dates, place, a published and verified funding amount (when there is one) and the canonical address. No eligibility rules,
 * application or source links, documents, contacts or internal records. The address is the same page for every visitor; the full
 * detail behind it needs an account. GET only, cacheable for a few minutes.
 */
export async function GET(request: Request) {
  const raw = Number(new URL(request.url).searchParams.get('limit'));
  const limit = Number.isInteger(raw) && raw >= 1 ? Math.min(raw, 12) : 6;
  const res = new URL(request.url).searchParams.get('funded') === '1' ? await listFundedOpportunities(limit) : await listPublicOpportunities(limit);
  if (!res.ok) return Response.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store', ...cors(request) } });
  const origin = siteOrigin();
  const items = res.data.map((o) => ({
    type: o.type, title: o.title, provider: o.provider, summary: o.summary, punchline: punchline(o, 'en'), punchlines: punchlines(o), closes_on: o.closesOn, starts_on: o.startsOn,
    location: o.location, status: o.status, funding_min: o.funding?.min ?? null, funding_max: o.funding?.max ?? null, url: `${origin}/en${o.path}`,
  }));
  return Response.json(
    { generated_at: new Date().toISOString(), items },
    { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600', 'X-Robots-Tag': 'noindex', ...cors(request) } },
  );
}
