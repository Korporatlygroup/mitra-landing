import { z } from 'zod';
import { trafficSource, siteOrigin } from '@/lib/insights';
import { uuidSchema } from '@/lib/schemas';
import { statsRpc } from '@/server/privileged';

const body = z.object({
  postId: uuidSchema,
  metric: z.enum(['view', 'official_click', 'share', 'register_click', 'listing_click']),
  utm: z.string().max(40).nullish(),
  referrer: z.string().max(300).default(''),
});

/** Anonymous daily counters for articles. Stores no person, address or cookie; always answers 204. */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204 });
  // Crawlers and the browser tests are not readers.
  if (/bot|crawl|spider|headless/i.test(request.headers.get('user-agent') ?? 'bot')) return done;
  const origin = request.headers.get('origin');
  const host = new URL(siteOrigin()).hostname;
  if (origin && ![host, new URL(request.url).hostname].includes(new URL(origin).hostname)) return done;
  const text = await request.text();
  if (text.length > 1000) return done;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return done;
  }
  const p = body.safeParse(json);
  if (!p.success) return done;
  await statsRpc('stats_record', { p_post: p.data.postId, p_metric: p.data.metric, p_source: trafficSource(p.data.utm ?? null, p.data.referrer, host) });
  return done;
}
