import { describe, expect, it } from 'vitest';
import data from '../../content/punchlines.json';
import { firstSentence, punchline } from '@/lib/punchline';
import { assignPhotos, photoFor } from '@/lib/opportunity-photos';

const [slug, entry] = Object.entries(data.entries)[0]!;

describe('punchline', () => {
  it('uses the reviewed line while the published text is unchanged, per locale', () => {
    const item = { path: `/business-help/${slug}`, summary: 'x', descHash: entry.source_hash };
    expect(punchline(item, 'en')).toBe(entry.punchline_en);
    expect(punchline(item, 'ms')).toBe(entry.punchline_ms);
    expect(punchline(item, 'zh-Hans')).toBe(entry['punchline_zh-Hans']);
  });
  it('falls back to a complete first sentence when the hash no longer matches, never an ellipsis', () => {
    const item = { path: `/business-help/${slug}`, summary: 'Support for new exporters. More detail follows that is long and truncated…', descHash: 'changed' };
    expect(punchline(item, 'en')).toBe('Support for new exporters.');
    expect(firstSentence('A very long opening that never ends and was cut off by the database snippet limit so it stops mid…')).toBeNull();
  });
  it('every entry is short, complete and free of ellipses in all languages', () => {
    for (const e of Object.values(data.entries)) {
      for (const k of ['punchline_en', 'punchline_ms', 'punchline_ta', 'punchline_zh-Hans']) {
        const v = (e as Record<string, string>)[k]!;
        expect(v.length).toBeGreaterThan(10);
        expect(v.length).toBeLessThanOrEqual(125);
        expect(v).not.toContain('…');
      }
    }
  });
});

describe('derived line', () => {
  it('keeps short complete sentences and cuts long ones only at a clause boundary', () => {
    expect(firstSentence('Micro financing from Agrobank.')).toBe('Micro financing from Agrobank.');
    expect(firstSentence('Government guarantee on financing')).toBe('Government guarantee on financing.');
    const long = 'Micro financing from Agrobank for operating costs and fixed assets in food and agriculture, with a long repayment period and many other conditions that continue for a while.';
    const out = firstSentence(long)!;
    expect(out).toBe('Micro financing from Agrobank for operating costs and fixed assets in food and agriculture.');
    expect(firstSentence('Financing for energy projects covering efficiency, renewables, green hydrogen and electric mobility and other things for businesses…')).toBe('Financing for energy projects covering efficiency, renewables.');
    expect(firstSentence('')).toBeNull();
    for (const t of [long, 'x'.repeat(300), 'A, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p, q, r, s, t, u, v, w, x, y, z, aa, bb…']) expect(firstSentence(t) ?? '').not.toMatch(/…|\.\.\./);
  });
});

describe('photo choice', () => {
  it('is topical and stable, and never a storefront for tech grants', () => {
    const a = photoFor('grant', '/business-help/x', 'CIP Spark pre-seed technology Cradle Fund');
    expect(a?.key.startsWith('tech-')).toBe(true);
    expect(photoFor('grant', '/business-help/x', 'CIP Spark pre-seed technology Cradle Fund')?.key).toBe(a?.key);
    expect(photoFor('financing', '/b/y', 'Micro financing for women entrepreneurs')?.key.startsWith('women-')).toBe(true);
    expect(photoFor('grant', '/b/z', 'Support for new exporters of halal food')?.key.startsWith('food-')).toBe(true);
    expect(photoFor('grant', '/b/q', 'A general grant')?.key.startsWith('grant')).toBe(false);
  });
  it('never repeats a photo within one list or against the excluded hero', () => {
    const mk = (n: string, text: string) => ({ path: `/business-help/${n}`, type: 'grant' as const, title: text, summary: null, provider: null });
    const items = [mk('a', 'CIP Spark technology'), mk('b', 'CIP Sprint technology'), mk('c', 'Alpha digital grant'), mk('d', 'Beta software grant')];
    const out = assignPhotos(items);
    expect(new Set(Object.values(out)).size).toBe(4);
    const hero = assignPhotos([items[0]!]);
    expect(Object.values(assignPhotos(items.slice(1), Object.values(hero)))).not.toContain(Object.values(hero)[0]);
  });
});
