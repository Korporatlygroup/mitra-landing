import { describe, expect, it } from 'vitest';
import { pickSubmission } from '@/lib/claim-docs';

const doc = (n: number, extra: object = {}) => ({ id: `d${n}`, created_at: `2026-12-${String(n).padStart(2, '0')}T00:00:00Z`, scan_status: 'clean' as const, ...extra });
const ids = (l: { id: string }[]) => l.map((d) => d.id);

describe('which files go with a submission', () => {
  const sent = { version: 1, submitted_at: '2026-12-06T00:00:00Z' };
  it('the first submission sends every usable file, so too many is reported', () => {
    expect(ids(pickSubmission([1, 2, 3, 4, 5, 6].map((n) => doc(n)), { version: 0, submitted_at: null }))).toHaveLength(6);
  });
  it('five sent, one added: the new file goes with the four newest earlier ones', () => {
    const all = [1, 2, 3, 4, 5, 8].map((n) => doc(n));
    expect(ids(pickSubmission(all, sent))).toEqual(['d8', 'd5', 'd4', 'd3', 'd2']);
  });
  it('infected and unscannable files are never included', () => {
    const all = [doc(1), doc(2, { scan_status: 'infected' }), doc(3, { scan_status: 'failed', scan_reason: 'encrypted' }), doc(8, { scan_status: 'pending' })];
    expect(ids(pickSubmission(all, sent))).toEqual(['d1', 'd8']);
  });
  it('no more than five', () => {
    expect(pickSubmission([1, 2, 3, 4, 5, 6, 7, 8].map((n) => doc(n)), sent)).toHaveLength(5);
  });
});
