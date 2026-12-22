// Business directory preview: read at BUILD time from the INOK app's public, read-only businesses feed (allow-listed fields only) and baked
// into static HTML. At most eight businesses per view. Any failure gives an empty list and the section is hidden; nothing is invented.
// Approved logos and covers are copied into public/directory-media at build (the app serves them same-origin only). INOK_DIRECTORY_URL
// overrides the feed base (local preview); "off" skips the request.
import http from 'node:http';
import https from 'node:https';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import site from '../../content/site.json';

export type Business = { slug: string; name: string; category: string | null; location: string | null; reviewed: boolean; logo: string | null; cover: string | null; url: string };
export type Chip = { slug: string; name: string; items: Business[] };

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null);

const get = (address: string, max: number) =>
  new Promise<{ body: Buffer; type: string }>((resolve, reject) => {
    const client = address.startsWith('https:') ? https : http;
    const req = client.get(address, { agent: false, headers: { connection: 'close' }, timeout: 10_000 }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => { size += c.length; if (size > max) req.destroy(new Error('too large')); else chunks.push(c); });
      res.on('error', reject);
      res.on('end', () => (res.statusCode === 200 ? resolve({ body: Buffer.concat(chunks), type: String(res.headers['content-type'] ?? '') }) : reject(new Error(`HTTP ${res.statusCode}`))));
    });
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
  });

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
async function image(url: unknown, origin: string): Promise<string | null> {
  if (typeof url !== 'string' || !url.startsWith(`${origin}/api/v1/listing-media/`) || /[?#\s"<>]/.test(url)) return null;
  try {
    const { body, type } = await get(url, 5_500_000);
    const ext = EXT[type.split(';')[0]];
    if (!ext) return null;
    const name = `${createHash('sha256').update(body).digest('hex').slice(0, 20)}.${ext}`;
    mkdirSync('public/directory-media', { recursive: true });
    writeFileSync(`public/directory-media/${name}`, body);
    return `/directory-media/${name}`;
  } catch {
    return null;
  }
}

export async function parseBusinesses(body: unknown, origin: string): Promise<Business[]> {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  const out: Business[] = [];
  for (const raw of items.slice(0, 8)) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const slug = text(r.slug, 120);
    const name = text(r.name, 120);
    const url = text(r.url, 300);
    if (!slug || !name || !url || !/^[a-z0-9-]+$/.test(slug) || url !== `${origin}/en/directory/${slug}`) continue;
    out.push({ slug, name, category: text(r.category, 80), location: text(r.location, 80), reviewed: r.reviewed === true, logo: await image(r.logo_url, origin), cover: await image(r.cover_url, origin), url });
  }
  return out;
}

const json = async (address: string) => JSON.parse((await get(address, 400_000)).body.toString('utf8')) as { categories?: { slug?: unknown; name?: unknown }[] };

async function load(): Promise<{ all: Business[]; chips: Chip[] }> {
  const base = process.env.INOK_DIRECTORY_URL ?? `${site.app.origin}/api/v1/public/businesses`;
  if (base === 'off') return { all: [], chips: [] };
  const origin = site.app.origin;
  try {
    const first = await json(`${base}?limit=8`);
    const all = await parseBusinesses(first, origin);
    if (all.length === 0) return { all: [], chips: [] };
    const cats = (first.categories ?? []).flatMap((c) => (typeof c.slug === 'string' && /^[a-z0-9-]{2,80}$/.test(c.slug) && text(c.name, 60) ? [{ slug: c.slug, name: text(c.name, 60)! }] : [])).slice(0, 6);
    const chips: Chip[] = [];
    for (const c of cats) {
      if (chips.length === 4) break;
      const items = await parseBusinesses(await json(`${base}?limit=8&category=${c.slug}`), origin).catch(() => []);
      if (items.length > 0) chips.push({ ...c, items });
    }
    return { all, chips };
  } catch (e) {
    console.warn(`[directory] feed unavailable, hiding the preview: ${(e as Error).message}`);
    return { all: [], chips: [] };
  }
}

export const directory = await load();
