import { describe, expect, it } from 'vitest';
import map from '@/content/programme-photos.json';
import records from '@/content/record-photos.json';
import fs from 'node:fs';
import path from 'node:path';
import { PHOTOS, assignPhotos, photoAlt, photoByKey } from '@/lib/opportunity-photos';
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
  it('keeps a licence register entry, every file size and a four-language description for each photograph', () => {
    const dir = path.join(import.meta.dirname, '..', '..', 'public', 'opportunity-photos');
    const credits = JSON.parse(fs.readFileSync(path.join(dir, 'credits.json'), 'utf8')) as { photos: Array<{ key: string; photographer: string; source: string; licence: string; licence_url: string }> };
    const all = Object.values(PHOTOS).flat();
    expect(all.length).toBeGreaterThanOrEqual(90);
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
    for (const p of all) {
      for (const l of ['en', 'ms', 'ta', 'zh-Hans']) {
        const text = photoAlt(p.key, l);
        expect(text, `${l} ${p.key}`).toBeTruthy();
        expect(text!.length, `${l} ${p.key}`).toBeGreaterThan(4);
      }
      expect(photoAlt(p.key, 'ms'), p.key).not.toBe(photoAlt(p.key, 'en'));
    }
  });

  it('uses no single-person portrait close-ups for programmes or fallbacks', () => {
    const removed = ['women-3', 'women-5', 'women-6', 'youth-5', 'trade-3', 'trade-4', 'health-2', 'tech-6', 'women-7', 'women-8', 'health-3'];
    const all = new Set(Object.values(PHOTOS).flat().map((p) => p.key));
    for (const k of removed) expect(all.has(k), k).toBe(false);
    const map = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'src', 'content', 'programme-photos.json'), 'utf8')) as { programmes: Record<string, { photo: string }> };
    for (const [slug, v] of Object.entries(map.programmes)) expect(all.has(v.photo), slug).toBe(true);
  });

  it('gives every published programme a mapped photograph with files, a credit and four-language alt text', () => {
    const dir = path.join(import.meta.dirname, '..', '..', 'public', 'opportunity-photos');
    const credits = new Set((JSON.parse(fs.readFileSync(path.join(dir, 'credits.json'), 'utf8')) as { photos: Array<{ key: string }> }).photos.map((p) => p.key));
    for (const [slug, v] of entries) {
      expect(v.photo, `${slug} has no photograph`).toBeTruthy();
      expect(credits.has(v.photo), `${slug}: no credit row for ${v.photo}`).toBe(true);
      for (const w of [480, 960, 1440]) for (const ext of ['avif', 'webp']) expect(fs.existsSync(path.join(dir, `${v.photo}-${w}.${ext}`)), `${slug}: ${v.photo}-${w}.${ext}`).toBe(true);
      for (const l of ['en', 'ms', 'ta', 'zh-Hans']) expect(photoAlt(v.photo, l), `${slug}: ${l} alt`).toBeTruthy();
    }
  });
  it('shows no photograph next to itself in any list order (featured strip, related, saved, catalogue sorts)', () => {
    const items = entries.map(([slug]) => ({ path: `/business-help/${slug}`, type: 'grant' as const, title: slug, summary: null, provider: null }));
    const check = (list: typeof items, label: string) => {
      const out = assignPhotos(list);
      for (let i = 1; i < list.length; i++) expect(out[list[i]!.path], `${label} #${i}`).not.toBe(out[list[i - 1]!.path]);
    };
    check(items, 'slug order');
    check([...items].reverse(), 'reverse');
    check([...items].sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path)), 'length order');
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let n = 0; n < 40; n++) {
      const shuffled = [...items].sort(() => rnd() - 0.5);
      check(shuffled.slice(0, 12), `shuffle ${n} (12 shown)`);
      check(shuffled, `shuffle ${n} (all)`);
    }
  });
});

describe('one photograph per opportunity', () => {
  const others = (records as { records: Record<string, string> }).records;
  const all = [...entries.map(([, v]) => v.photo), ...Object.values(others)];
  it('never uses a photograph for two records, across programmes, events, tenders, resources and announcements', () => {
    expect(all.length).toBeGreaterThanOrEqual(232);
    expect(new Set(all).size).toBe(all.length);
  });
  it('shows the same photograph on every surface that asks by address', () => {
    for (const [id, key] of Object.entries(others)) {
      expect(programmePhotoKey(`/en/business-help/opportunities/${id}`), id).toBe(key);
      expect(photoByKey(key), id).not.toBeNull();
    }
  });
});
