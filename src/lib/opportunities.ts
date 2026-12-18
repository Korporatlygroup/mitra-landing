// "Latest Business Opportunities": read once at BUILD time from the INOK app's public feed and baked into static HTML, so the page
// needs no key, no database access, no client script and no CSP change. The feed is already allow-listed by the app; every field is
// checked and length-capped again here, and links must point into the app. Any failure gives an honest empty state, never invented items.
// INOK_OPPORTUNITIES_URL overrides the feed (local preview); "off" skips the request.
import site from '../../content/site.json';

export type Opportunity = {
  type: keyof typeof site.opportunities.types;
  title: string;
  provider: string | null;
  summary: string | null;
  closesOn: string | null;
  startsOn: string | null;
  status: 'open' | 'upcoming' | null;
  url: string;
};

const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2}))?$/;
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null);
const date = (v: unknown) => (typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);

export function parseFeed(body: unknown, origin: string, now: Date = new Date()): Opportunity[] {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  const today = now.toISOString().slice(0, 10);
  return items
    .flatMap((raw): Opportunity[] => {
      const r = (raw ?? {}) as Record<string, unknown>;
      const title = text(r.title, 160);
      const url = text(r.url, 400);
      if (!title || !url || typeof r.type !== 'string' || !Object.hasOwn(site.opportunities.types, r.type)) return [];
      if (!url.startsWith(`${origin}/en/business-help/`) || /[?#\s"<>]/.test(url)) return [];
      const closesOn = date(r.closes_on);
      if (closesOn && (closesOn.length === 10 ? closesOn < today : Date.parse(closesOn) < now.getTime())) return [];
      return [{
        type: r.type as Opportunity['type'], title, url, closesOn, startsOn: date(r.starts_on),
        provider: text(r.provider, 120), summary: text(r.summary, 220),
        status: r.status === 'open' || r.status === 'upcoming' ? r.status : null,
      }];
    })
    .slice(0, 6);
}

async function load(): Promise<Opportunity[]> {
  const feed = process.env.INOK_OPPORTUNITIES_URL ?? `${site.app.origin}/api/v1/public/opportunities?limit=6`;
  if (feed === 'off') return [];
  try {
    const res = await fetch(feed, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseFeed(await res.json(), site.app.origin);
  } catch (e) {
    console.warn(`[opportunities] feed unavailable, showing the empty state: ${(e as Error).message}`);
    return [];
  }
}

export const opportunities = await load();

/** Calendar dates are shown as written; timestamps (tender closing) in Malaysian time. */
export const formatDay = (value: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: value.length === 10 ? 'UTC' : 'Asia/Kuala_Lumpur' }).format(new Date(value));
