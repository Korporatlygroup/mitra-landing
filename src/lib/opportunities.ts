// "Latest Business Opportunities": read once at BUILD time from the INOK app's public feed and baked into static HTML, so the page
// needs no key, no database access, no client script and no CSP change. The feed is already allow-listed by the app; every field is
// checked and length-capped again here, and links must point into the app. Any failure gives an honest empty state, never invented items.
// INOK_OPPORTUNITIES_URL overrides the feed (local preview); "off" skips the request.
import http from 'node:http';
import https from 'node:https';
import site from '../../content/site.json';

export type Opportunity = {
  type: keyof typeof site.opportunities.types;
  title: string;
  provider: string | null;
  summary: string | null;
  punchline: string | null;
  punchlines: Record<string, string>;
  closesOn: string | null;
  startsOn: string | null;
  status: 'open' | 'upcoming' | null;
  fundingMin: number | null;
  fundingMax: number | null;
  url: string;
};

const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2}))?$/;
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null);
const amount = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e10 ? Math.round(v) : null);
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
        provider: text(r.provider, 120), summary: text(r.summary, 220), punchline: text(r.punchline, 130), punchlines: Object.fromEntries(Object.entries((r.punchlines && typeof r.punchlines === 'object' ? r.punchlines : {}) as Record<string, unknown>).flatMap(([k, v]) => (['en', 'ms', 'ta', 'zh-Hans'].includes(k) && text(v, 130) ? [[k, text(v, 130)!]] : []))),
        status: r.status === 'open' || r.status === 'upcoming' ? r.status : null,
        fundingMin: amount(r.funding_min),
        fundingMax: amount(r.funding_max),
      }];
    })
    .slice(0, 6);
}

// node:http with its own one-off connection, not fetch: on Windows, fetch's pooled sockets still closing when `astro build` exits
// crash Node (libuv "UV_HANDLE_CLOSING" assertion), which would fail a by-hand deploy.
const getJson = (address: string) =>
  new Promise<unknown>((resolve, reject) => {
    const client = address.startsWith('https:') ? https : http;
    const req = client.get(address, { agent: false, headers: { accept: 'application/json', connection: 'close' }, timeout: 10_000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        body += chunk;
        if (body.length > 200_000) req.destroy(new Error('feed too large'));
      });
      res.on('error', reject);
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
        try {
          resolve(JSON.parse(body));
        } catch {
          reject(new Error('feed is not JSON'));
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
  });

async function load(): Promise<Opportunity[]> {
  const feed = process.env.INOK_OPPORTUNITIES_URL ?? `${site.app.origin}/api/v1/public/opportunities?limit=6&funded=1`;
  if (feed === 'off') return [];
  try {
    return parseFeed(await getJson(feed), site.app.origin);
  } catch (e) {
    console.warn(`[opportunities] feed unavailable, showing the empty state: ${(e as Error).message}`);
    return [];
  }
}

export const opportunities = await load();

/** Calendar dates are shown as written; timestamps (tender closing) in Malaysian time. */
export const formatDay = (value: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: value.length === 10 ? 'UTC' : 'Asia/Kuala_Lumpur' }).format(new Date(value));
