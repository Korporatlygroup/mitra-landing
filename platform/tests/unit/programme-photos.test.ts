import { describe, expect, it } from 'vitest';
import map from '@/content/programme-photos.json';
import fs from 'node:fs';
import path from 'node:path';
import { PHOTOS, photoByKey, photoGroup } from '@/lib/opportunity-photos';
import { programmePhotoKey, programmeSlug } from '@/lib/programme-photo-map';

const entries = Object.entries((map as { programmes: Record<string, { photo: string; topical: boolean }> }).programmes);

describe('programme photograph map', () => {
  it('maps every audited programme to a licensed photograph that exists', () => {
    expect(entries).toHaveLength(152);
    for (const [slug, v] of entries) expect(photoByKey(v.photo), slug).not.toBeNull();
  });
  it('never gives the same photograph to two programmes in a row (slug order)', () => {
    const keys = entries.map(([, v]) => v.photo);
    for (let i = 1; i < keys.length; i++) expect(keys[i], `${entries[i]![0]} repeats the one before`).not.toBe(keys[i - 1]);
  });
  it('reads the slug from a programme path only', () => {
    expect(programmeSlug('/en/business-help/cip-spark-c14b8f23')).toBe('cip-spark-c14b8f23');
    expect(programmeSlug('/business-help/opportunities/event/abc')).toBeNull();
    expect(programmeSlug('/business-help/find')).toBeNull();
    expect(programmePhotoKey('/business-help/cip-spark-c14b8f23')).toBe(entries.find(([s]) => s === 'cip-spark-c14b8f23')![1].photo);
  });
  it('matches most programmes to their subject, not only to a type', () => {
    expect(entries.filter(([, v]) => v.topical).length).toBeGreaterThanOrEqual(120);
  });
  it('keeps a licence register entry, every file size and a translated description for each photograph', () => {
    const dir = path.join(import.meta.dirname, '..', '..', 'public', 'opportunity-photos');
    const credits = JSON.parse(fs.readFileSync(path.join(dir, 'credits.json'), 'utf8')) as { photos: Array<{ key: string; photographer: string; source: string; licence: string; licence_url: string }> };
    const all = Object.values(PHOTOS).flat();
    expect(all.length).toBeGreaterThanOrEqual(100);
    expect(credits.photos.map((p) => p.key).sort()).toEqual(all.map((p) => p.key).sort());
    const csv = fs.readFileSync(path.join(dir, 'credits.csv'), 'utf8').trim().split('\n');
    expect(csv.length - 1).toBe(all.length);
    for (const c of credits.photos) {
      expect(c.photographer, c.key).toBeTruthy();
      expect(c.source, c.key).toMatch(/^https:\/\/(unsplash|www\.pexels)\.com\//);
      expect(c.licence, c.key).toMatch(/^(Unsplash|Pexels) License$/);
      for (const w of [480, 960, 1440]) for (const ext of ['avif', 'webp']) expect(fs.existsSync(path.join(dir, `${c.key}-${w}.${ext}`)), `${c.key}-${w}.${ext}`).toBe(true);
      expect(fs.statSync(path.join(dir, `${c.key}-480.webp`)).size, c.key).toBeLessThanOrEqual(120_000);
    }
    const groups = new Set(all.map((p) => photoGroup(p.key)));
    for (const l of ['en', 'ms', 'ta', 'zh-Hans']) {
      const alt = (JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'messages', 'public', `${l}.json`), 'utf8')) as { pubopp: { photoAlt: Record<string, string> } }).pubopp.photoAlt;
      for (const g of groups) expect(alt[g], `${l} ${g}`).toBeTruthy();
    }
  });
});
