// LOCAL ONLY. Adds realistic marketplace data to the fictional demo businesses made by scripts/demo-seed.mjs: real photographs
// for products, services, recent work, shop covers and galleries, structured specifications, price states and availability.
//
// Usage (from platform/, after scripts/demo-seed.mjs on the same local stack):
//   DEMO_OUT_DIR=<the folder used for demo-seed> node scripts/market-seed.mjs
//
// Photographs come from Wikimedia Commons and only files under CC0, public domain, CC BY or CC BY-SA are used. Every file used is
// listed with its author, licence and source page in scripts/market-seed-credits.csv. The files themselves are cached in
// .demo-local/market-photos (git-ignored) and are never committed or deployed. Logos are generated lettermarks (no third-party logo).
//
// Everything is created through the same paths the application uses: the owner signs in and saves, submits and (for listings) submits
// again; an administrator approves with a stepped-up session; photos go through the service-role registration functions the upload
// routes call after validation and scanning. Idempotent: every step checks first. Passwords stay in the demo credentials file.
import { createHash, createHmac } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { DEMO_DOMAIN, anonClient, assertLocal, must, root, serviceClient, sql } from './demo-lib.mjs';
import { MARKET, MONOGRAM } from './market-seed-data.mjs';

await assertLocal();
const OUT = process.env.DEMO_OUT_DIR || join(root, '.demo-local');
const CRED_FILE = join(OUT, 'credentials.local.txt');
const CACHE = join(root, '.demo-local', 'market-photos');
mkdirSync(CACHE, { recursive: true });
const CREDITS_FILE = join(root, 'scripts', 'market-seed-credits.csv');
const UA = 'inok-local-seed/1.0 (test data for a local development database)';
const svc = serviceClient();
const log = (m) => console.log(`[market] ${m}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ALLOWED_LICENSE = /^(CC0|Public domain|CC BY(-SA)? [0-9])/i;

// ------------------------------------------------------------------------------------------------ credentials and sessions
const creds = new Map();
for (const line of readFileSync(CRED_FILE, 'utf8').split(/\r?\n/)) {
  if (!line || line.startsWith('#')) continue;
  const [email, password, totp, role] = line.split('\t');
  if (email && password) creds.set(email, { password, totp: totp || '', role });
}
function base32Decode(input) {
  const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of input.replace(/=+$/, '').toUpperCase()) bits += a.indexOf(ch).toString(2).padStart(5, '0');
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
function totp(secret, atMs = Date.now()) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(Math.floor(atMs / 30_000)));
  const h = createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 0x0f;
  return ((((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).toString().padStart(6, '0');
}
async function signIn(email, mfa = false) {
  const c = creds.get(email);
  if (!c) throw new Error(`no demo credentials for ${email}`);
  const client = anonClient();
  must(await client.auth.signInWithPassword({ email, password: c.password }), `sign in ${email}`);
  if (mfa) {
    const f = must(await client.auth.mfa.listFactors(), 'listFactors').totp.find((x) => x.status === 'verified');
    if (!f) throw new Error(`${email} has no verified authenticator`);
    const ch = must(await client.auth.mfa.challenge({ factorId: f.id }), 'mfa.challenge');
    must(await client.auth.mfa.verify({ factorId: f.id, challengeId: ch.id, code: totp(c.totp) }), 'mfa.verify');
  }
  return client;
}

// ------------------------------------------------------------------------------------------------ photographs (Wikimedia Commons)
const credits = new Map(); // file -> row
const usedTitles = new Set();
if (existsSync(CREDITS_FILE)) {
  for (const line of readFileSync(CREDITS_FILE, 'utf8').split(/\r?\n/).slice(1)) {
    if (!line) continue;
    const cells = [...line.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"'));
    credits.set(cells[0], { file: cells[0], title: cells[1], author: cells[2], license: cells[3], licenseUrl: cells[4], source: cells[5], used: cells[6] });
    usedTitles.add(cells[1]);
  }
}
const stripHtml = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
async function api(url) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    const j = await r.json().catch(() => null);
    if (j && !j.error) return j;
    await sleep(2500 + i * 1500);
  }
  return null;
}
const searchCache = join(CACHE, 'searches.json');
const searches = existsSync(searchCache) ? JSON.parse(readFileSync(searchCache, 'utf8')) : {};
async function search(q) {
  if (searches[q]) return searches[q];
  const j = await api(`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=12&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280&iiextmetadatafilter=LicenseShortName|LicenseUrl|Artist|ImageDescription|Categories`);
  const out = [];
  for (const p of Object.values(j?.query?.pages ?? {}).sort((a, b) => a.index - b.index)) {
    const i = p.imageinfo?.[0];
    if (!i || i.mime !== 'image/jpeg' || i.width < 900 || i.height < 600) continue;
    const m = i.extmetadata || {};
    const license = stripHtml(m.LicenseShortName?.value);
    if (!ALLOWED_LICENSE.test(license)) continue;
    if (/-NC|-ND|fair use|non-free/i.test(license)) continue;
    const text = `${p.title} ${stripHtml(m.ImageDescription?.value)} ${stripHtml(m.Categories?.value)}`.toLowerCase();
    if (/poster|diagram|\bmap\b|stamp|banknote|coin|certificate|screenshot|logo|icon|flag|drawing|painting|illustration|cartoon|statue|portrait|wedding dress|\bsvg\b/.test(text)) continue;
    out.push({ text, title: p.title.replace(/^File:/, ''), thumb: i.thumburl || i.url, page: i.descriptionurl, w: i.width, h: i.height, license, licenseUrl: m.LicenseUrl?.value || '', author: stripHtml(m.Artist?.value).slice(0, 80) || 'Unknown' });
  }
  searches[q] = out;
  writeFileSync(searchCache, JSON.stringify(searches, null, 1));
  await sleep(700);
  return out;
}
/** Returns up to `count` processed jpeg buffers for the search words, skipping photos already used for something else. */
async function photos(queries, count, usedFor, shape = { w: 1280, h: 960 }) {
  const got = [];
  for (let round = 0; got.length < count && round < 4; round++) {
    for (const q of queries) {
      const words = q.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4 && !['with', 'from', 'stacked', 'stack', 'pile'].includes(w));
      const relevant = (h) => words.some((w) => h.text.includes(w) || h.text.includes(w.replace(/s$/, '')));
      const hits = (await search(q)).filter((h) => relevant(h) && !usedTitles.has(h.title) && h.w >= h.h * 0.8 && (shape.w < shape.h * 2 || h.w >= h.h * 1.25));
      const h = hits[0];
      if (!h) continue;
      const slug = createHash('sha1').update(h.title).digest('hex').slice(0, 12);
      const file = `${slug}-${shape.w}x${shape.h}.jpg`;
      const path = join(CACHE, file);
      if (!existsSync(path)) {
        let bytes = null;
        for (let t = 0; t < 4 && !bytes; t++) {
          const r = await fetch(h.thumb, { headers: { 'User-Agent': UA } });
          if (r.ok) bytes = Buffer.from(await r.arrayBuffer());
          else await sleep(3000 + t * 2000);
        }
        if (!bytes) { usedTitles.add(h.title); continue; }
        // Cover-crop to the shape the page shows, drop all metadata, re-encode.
        const out = await sharp(bytes).rotate().resize(shape.w, shape.h, { fit: 'cover', position: 'attention' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
        writeFileSync(path, out);
        await sleep(500);
      }
      usedTitles.add(h.title);
      credits.set(file, { file, title: h.title, author: h.author, license: h.license, licenseUrl: h.licenseUrl, source: h.page, used: usedFor });
      got.push({ file, path, bytes: readFileSync(path) });
      if (got.length >= count) break;
    }
  }
  return got;
}
function saveCredits() {
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const rows = [...credits.values()].sort((a, b) => a.used.localeCompare(b.used) || a.file.localeCompare(b.file));
  writeFileSync(CREDITS_FILE, ['file,commons_title,author,licence,licence_url,source_page,used_for', ...rows.map((r) => [r.file, r.title, r.author, r.license, r.licenseUrl, r.source, r.used].map(q).join(','))].join('\n') + '\n');
}

// ------------------------------------------------------------------------------------------------ helpers
async function upload(orgId, bytes) {
  const path = `listings/${orgId}/${crypto.randomUUID()}.jpg`;
  const r = await svc.storage.from('listing-media').upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
  if (r.error) throw new Error(`storage upload failed: ${r.error.message}`);
  return path;
}
const sha = (b) => createHash('sha256').update(b).digest('hex');
function logo(name, i) {
  const [fg, bg] = MONOGRAM[i % MONOGRAM.length];
  const letters = name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" rx="72" fill="${bg}"/><rect x="24" y="24" width="464" height="464" rx="52" fill="none" stroke="${fg}" stroke-width="8"/><text x="256" y="320" text-anchor="middle" font-family="Georgia, serif" font-size="210" font-weight="700" fill="${fg}">${letters}</text></svg>`)).png().toBuffer();
}

// ------------------------------------------------------------------------------------------------ main
const reviewerEmail = `admin-one@${DEMO_DOMAIN}`;
const reviewer = await signIn(reviewerEmail, true);
const ownerEmail = (key) => (key === 'packaging' ? `seller-owner@${DEMO_DOMAIN}` : `owner-${key}@${DEMO_DOMAIN}`);
const only = process.env.MARKET_ONLY ? new Set(process.env.MARKET_ONLY.split(',')) : null;
let index = 0;
for (const [key, def] of Object.entries(MARKET)) {
  index++;
  if (only && !only.has(key)) continue;
  const email = ownerEmail(key);
  const u = (await sql('select id from auth.users where email = $1', [email]))[0];
  const org = u && (await sql(`select o.id, o.name from public.organisations o join public.memberships m on m.org_id = o.id where m.user_id = $1 and o.type = 'business' and m.status = 'active' order by o.created_at limit 1`, [u.id]))[0];
  if (!org) { log(`skip ${key}: no organisation`); continue; }
  const s = await signIn(email);
  const cat = (await sql(`select c.slug from public.business_profile_categories pc join public.business_categories c on c.id = pc.category_id where pc.org_id = $1 order by pc.position nulls last limit 1`, [org.id]).catch(() => []))[0]?.slug;
  log(`${org.name}`);

  // --- products, services and recent work
  const items = [
    ...Object.entries(def.items ?? {}).map(([name, d]) => ({ name, ...d, existing: true })),
    ...(def.extra ?? []).map((d) => ({ ...d, existing: false })),
    ...(def.projects ?? []).map((d) => ({ kind: 'project', name: d.name, desc: d.desc, date: d.date, q: d.q, set: { specs: [] }, existing: false })),
  ];
  for (const it of items) {
    let row = (await sql(`select * from public.biz_products where org_id = $1 and name = $2 and status <> 'archived'`, [org.id, it.name]))[0];
    const hasMedia = row && Number((await sql('select count(*)::int as n from public.biz_product_media where product_id = $1', [row.id]))[0].n) > 0;
    if (row && hasMedia && (row.status === 'live' || row.status === 'in_review')) continue;
    const set = it.set ?? {};
    const data = {
      kind: it.kind ?? row?.kind ?? 'product', name: it.name, description: (row?.description ?? it.desc ?? '').replace(/ Demo item\.$/, ''),
      price_cents: row ? (row.price_cents ?? '') : it.price ?? '', unit: row?.unit ?? it.unit ?? '', min_order: row?.min_order ?? it.min ?? '',
      ask_for_quote: row ? Boolean(row.ask_for_quote) : !it.price && it.kind !== 'project',
      price_from: Boolean(it.from ?? row?.price_from), availability: set.availability ?? '', lead_time_days: set.lead != null ? String(set.lead) : '',
      delivery_note: set.delivery ?? '', specs: (set.specs ?? []).map(([label, value]) => ({ label, value })),
      project_date: it.date ?? '', ...(cat ? { category_slug: cat } : {}),
    };
    if (data.kind === 'project') Object.assign(data, { price_cents: '', unit: '', min_order: '', ask_for_quote: false });
    const saved = must(await s.rpc('biz_product_save', { p_org: org.id, p_id: row?.id ?? null, p_expected_version: row?.version ?? 0, p_data: data }), `biz_product_save ${it.name}`);
    let id = saved.id;
    if (!hasMedia) {
      const files = await photos(it.q, it.kind === 'project' ? 3 : 3, `${org.name}: ${it.name}`);
      for (const [n, f] of files.entries()) {
        const path = await upload(org.id, f.bytes);
        must(await svc.rpc('service_register_biz_product_media', { p_org: org.id, p_user: u.id, p_product: id, p_mime: 'image/jpeg', p_size: f.bytes.length, p_sha256: sha(f.bytes), p_storage_path: path, p_alt: n === 0 ? it.name : `${it.name}, view ${n + 1}` }), `register media ${it.name}`);
      }
      log(`  ${it.name}: ${files.length} photos`);
    }
    row = (await sql('select id, status, version from public.biz_products where id = $1', [id]))[0];
    if (row.status === 'draft' || row.status === 'changes_requested') {
      const sub = await s.rpc('biz_product_submit', { p_org: org.id, p_id: id, p_expected_version: row.version });
      if (sub.error) { log(`  submit failed for ${it.name}: ${sub.error.message}`); continue; }
      row = (await sql('select id, status, version from public.biz_products where id = $1', [id]))[0];
    }
    if (row.status === 'in_review') must(await reviewer.rpc('admin_biz_product_decide', { p_id: id, p_decision: 'approve', p_note: null, p_expected_version: row.version }), `approve ${it.name}`);
  }

  if (def.spare) {
    const dir = join(CACHE, 'spare');
    mkdirSync(dir, { recursive: true });
    if (!existsSync(join(dir, `${key}-1.jpg`))) {
      const sp = await photos(def.spare, 3, `${org.name}: walkthrough upload (not published)`);
      sp.forEach((f, n) => writeFileSync(join(dir, `${key}-${n + 1}.jpg`), f.bytes));
    }
  }

  // --- logo, banner and gallery photos of the profile, then one approval of the profile
  const have = new Set((await sql(`select kind from public.business_listing_media where org_id = $1 and state in ('draft', 'live')`, [org.id])).map((r) => r.kind));
  const want = [];
  if (!have.has('logo')) want.push(['logo', await logo(org.name.replace(/ \(Demo\)$/, ''), index)]);
  if (!have.has('banner')) { const [b] = await photos([def.banner], 1, `${org.name}: profile cover`, { w: 1600, h: 560 }); if (b) want.push(['banner', b.bytes]); }
  const galleryNow = [...have].filter((k) => k.startsWith('gallery_')).length;
  if (galleryNow === 0) {
    const g = await photos(def.gallery, Math.min(def.gallery.length + 1, 4), `${org.name}: profile gallery`, { w: 1280, h: 960 });
    g.forEach((f, n) => want.push([`gallery_${n + 1}`, f.bytes]));
  }
  for (const [kind, bytes] of want) {
    const mime = kind === 'logo' ? 'image/png' : 'image/jpeg';
    const path = `listings/${org.id}/${crypto.randomUUID()}.${kind === 'logo' ? 'png' : 'jpg'}`;
    const up = await svc.storage.from('listing-media').upload(path, bytes, { contentType: mime });
    if (up.error) throw new Error(`storage upload failed: ${up.error.message}`);
    must(await svc.rpc('service_register_listing_media', { p_org: org.id, p_user: u.id, p_kind: kind, p_mime: mime, p_size: bytes.length, p_sha256: sha(bytes), p_storage_path: path }), `register ${kind}`);
  }
  if (want.length) {
    let l = (await sql('select draft_version, review_status from public.business_listings where org_id = $1', [org.id]))[0];
    if (l.review_status !== 'pending_review') {
      must(await s.rpc('submit_listing', { p_org: org.id, p_expected_version: l.draft_version }), 'submit_listing');
      l = (await sql('select draft_version from public.business_listings where org_id = $1', [org.id]))[0];
    }
    must(await reviewer.rpc('review_listing', { p_org: org.id, p_decision: 'approve', p_reason: null, p_expected_version: l.draft_version }), 'review_listing');
    log(`  profile media published (${want.map((w) => w[0]).join(', ')})`);
  }
  saveCredits();
}
saveCredits();
log(`done. ${credits.size} photographs credited in scripts/market-seed-credits.csv`);
