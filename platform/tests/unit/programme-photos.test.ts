import { describe, expect, it } from 'vitest';
import map from '@/content/programme-photos.json';
import { photoByKey } from '@/lib/opportunity-photos';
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
    expect(entries.filter(([, v]) => v.topical).length).toBeGreaterThanOrEqual(110);
  });
});
