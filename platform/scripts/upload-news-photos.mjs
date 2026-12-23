// Owner-run step 1 of 2 for the News photo backfill: uploads the licensed cover photographs listed in
// content/news-photos/manifest.json to the public insight-covers bucket under the fixed names in the manifest
// (<cover>-w.webp and <cover>-s.webp). Nothing in the database changes here: step 2 is migration
// 20260701000321_news_photo_covers.sql, which points the articles at these files. Run this first, so no article ever
// points at a missing file.
//
//   node scripts/upload-news-photos.mjs             dry run: checks the files and the bucket
//   node scripts/upload-news-photos.mjs --apply     uploads (safe to repeat: same names are overwritten with the same bytes)
//   node scripts/upload-news-photos.mjs --rollback  removes these files (after the covers were unset, see the migration header)
//
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in the environment (never printed).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.');
const mode = process.argv.includes('--rollback') ? 'rollback' : process.argv.includes('--apply') ? 'apply' : 'dry';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'content', 'news-photos');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
const db = createClient(url, key, { auth: { persistSession: false } });
const BUCKET = 'insight-covers';
console.log(`mode: ${mode}; host: ${new URL(url).host}`);

const isWebp = (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';

for (const a of manifest.articles) {
  const base = a.cover_path.replace(/-w\.webp$/, '');
  const files = [
    [`${base}-w.webp`, join(dir, `${a.slug}-w.webp`)],
    [`${base}-s.webp`, join(dir, `${a.slug}-s.webp`)],
  ];
  for (const [name, file] of files) {
    if (mode === 'rollback') {
      const { error } = await db.storage.from(BUCKET).remove([name]);
      console.log(error ? 'FAILED' : 'removed', name);
      continue;
    }
    const bytes = readFileSync(file);
    if (!isWebp(bytes) || bytes.length > 700 * 1024) throw new Error(`bad image file for ${a.slug}`);
    if (mode === 'dry') {
      console.log('would upload', name, `${Math.round(bytes.length / 1024)} KB`);
      continue;
    }
    const { error } = await db.storage.from(BUCKET).upload(name, bytes, { contentType: 'image/webp', upsert: true });
    if (error) throw new Error(`upload failed: ${name}`);
    console.log('uploaded', name);
  }
}
