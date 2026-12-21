// Downloads the licensed photographs listed in content/news-photos/manifest.json from Wikimedia Commons and writes the
// web copies next to the manifest: <slug>-w.webp (1600x900) and <slug>-s.webp (640x360). Uses sharp, already installed with Next.
// Run: node scripts/build-news-photos.mjs   (skips files that already exist; --force rebuilds)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'content', 'news-photos');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
const force = process.argv.includes('--force');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function download(name) {
  const url = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(name.replace(/ /g, '_'))}?width=2400`;
  for (let i = 0; i < 6; i++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'INOK-news-images/1.0' } });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    await sleep(8000 * (i + 1));
  }
  throw new Error(`could not download ${name}`);
}

for (const a of manifest.articles) {
  const wide = join(dir, `${a.slug}-w.webp`);
  const small = join(dir, `${a.slug}-s.webp`);
  if (!force && existsSync(wide) && existsSync(small)) continue;
  const src = await download(a.file);
  // sharp re-encodes the picture, which also drops camera and location metadata.
  const base = sharp(src).rotate().resize(1600, 900, { fit: 'cover', position: 'attention' });
  writeFileSync(wide, await base.clone().webp({ quality: 76 }).toBuffer());
  writeFileSync(small, await sharp(src).rotate().resize(640, 360, { fit: 'cover', position: 'attention' }).webp({ quality: 72 }).toBuffer());
  console.log('built', a.slug);
  await sleep(2500);
}
