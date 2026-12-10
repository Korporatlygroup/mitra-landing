import { calendarFile, siteOrigin } from '@/lib/insights';
import { getInsight, getInsightExtra } from '@/server/services/news';
import { getOptionalUser } from '@/server/session';

export const dynamic = 'force-dynamic';

/** "Add to calendar" for a published article's event or closing date. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase } = await getOptionalUser();
  if (!supabase || !/^[a-z0-9-]{3,100}$/.test(slug)) return new Response(null, { status: 404 });
  const r = await getInsight(supabase, slug);
  if (!r.ok) return new Response(null, { status: 404 });
  const x = await getInsightExtra(supabase, r.data.id);
  const starts = (x.ok ? x.data.event_starts_on : null) ?? r.data.deadline_on;
  if (!starts) return new Response(null, { status: 404 });
  const body = calendarFile({
    uid: r.data.id,
    title: r.data.title,
    starts,
    ends: x.ok ? x.data.event_ends_on : null,
    location: x.ok ? x.data.event_venue : null,
    url: `${siteOrigin()}/${r.data.language}/news/${r.data.slug}`,
  });
  return new Response(body, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `attachment; filename="${r.data.slug}.ics"` } });
}
