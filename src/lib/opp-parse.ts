// Feed parsing shared by the build (static cards) and the browser (the runtime refresh): every field is checked and length-capped here.
export type Opportunity = {
  type: string;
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

export function parseFeed(body: unknown, origin: string, types: readonly string[], now: Date = new Date()): Opportunity[] {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  const today = now.toISOString().slice(0, 10);
  return items
    .flatMap((raw): Opportunity[] => {
      const r = (raw ?? {}) as Record<string, unknown>;
      const title = text(r.title, 160);
      const url = text(r.url, 400);
      if (!title || !url || typeof r.type !== 'string' || !types.includes(r.type)) return [];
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


/** Calendar dates are shown as written; timestamps (tender closing) in Malaysian time. */
export const formatDay = (value: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: value.length === 10 ? 'UTC' : 'Asia/Kuala_Lumpur' }).format(new Date(value));
