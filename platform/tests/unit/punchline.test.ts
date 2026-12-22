import { describe, expect, it } from 'vitest';
import data from '../../content/punchlines.json';
import { firstSentence, punchline } from '@/lib/punchline';
import { photoFor } from '@/lib/opportunity-photos';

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

describe('photo choice', () => {
  it('is topical and stable, and never a storefront for tech grants', () => {
    const a = photoFor('grant', '/business-help/x', 'CIP Spark pre-seed technology Cradle Fund');
    expect(a?.key.startsWith('tech-')).toBe(true);
    expect(photoFor('grant', '/business-help/x', 'CIP Spark pre-seed technology Cradle Fund')?.key).toBe(a?.key);
    expect(photoFor('financing', '/b/y', 'Micro financing for women entrepreneurs')?.key.startsWith('women-')).toBe(true);
    expect(photoFor('grant', '/b/z', 'Support for new exporters of halal food')?.key.startsWith('food-')).toBe(true);
    expect(photoFor('grant', '/b/q', 'A general grant')?.key.startsWith('grant')).toBe(false);
  });
});
