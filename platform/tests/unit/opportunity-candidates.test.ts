import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALLOWED_PROVIDER_TYPES, partitionByProvider, providerAllowed, toCandidate } from '../../scripts/opportunity-candidates.mjs';

const dir = path.join(__dirname, '..', '..', 'docs', 'opportunity-research');
const records = JSON.parse(fs.readFileSync(path.join(dir, 'opportunities.json'), 'utf8')) as Record<string, unknown>[];
const base = { title: 'Synthetic scheme', provider: 'Synthetic Agency', source_url: 'https://agency.gov.my/x', opportunity_type: 'grant', currency: 'MYR' };

describe('only government and government-backed bank providers become candidates', () => {
  it('allows exactly the two provider types', () => {
    expect([...ALLOWED_PROVIDER_TYPES]).toEqual(['government', 'government_backed_bank']);
    expect(providerAllowed({ ...base, provider_type: 'government' })).toBe(true);
    expect(providerAllowed({ ...base, provider_type: 'government_backed_bank' })).toBe(true);
  });

  it('refuses a private, undecided or missing provider type', () => {
    for (const t of ['private', 'commercial_bank', 'owner_decision_needed', '', null, undefined]) {
      expect(providerAllowed({ ...base, provider_type: t })).toBe(false);
      expect(() => toCandidate({ ...base, provider_type: t })).toThrow(/refused/);
    }
  });

  it('partitions records and says why each was refused', () => {
    const { allowed, refused } = partitionByProvider([{ ...base, provider_type: 'government' }, { ...base, title: 'Private fair', provider_type: 'private' }, { ...base, title: 'No type' }]);
    expect(allowed).toHaveLength(1);
    expect(refused).toEqual([
      { title: 'Private fair', provider: 'Synthetic Agency', provider_type: 'private' },
      { title: 'No type', provider: 'Synthetic Agency', provider_type: null },
    ]);
  });

  it('every researched record states an allowed provider type, with no undecided records left', () => {
    for (const r of records) expect(['government', 'government_backed_bank']).toContain(r.provider_type);
  });

  it('the owner decisions are applied: MIDF as government-backed bank, Hijrah Selangor as government, Indusfood and Krishimela removed', () => {
    const midf = records.filter((r) => String(r.provider).startsWith('MIDF'));
    expect(midf).toHaveLength(8);
    for (const r of midf) expect(r.provider_type).toBe('government_backed_bank');
    expect(records.find((r) => r.provider === 'Yayasan Hijrah Selangor')?.provider_type).toBe('government');
    const titles = records.map((r) => String(r.title));
    expect(titles.some((t) => /Indusfood|Krishimela/.test(t))).toBe(false);
  });

  it('none of the 12 private-organiser records remains in the research file', () => {
    const titles = records.map((r) => String(r.title));
    for (const gone of [/Maybank/, /AgriTech India/, /Global Food Pro/, /Agricon/, /\bMIFF\b/, /Metaltech/, /\bFHM\b/, /\bMIFB\b/, /Cosmobeaut/, /FMM ESG/])
      expect(titles.some((t) => gone.test(t))).toBe(false);
  });

  it('the generated candidates file holds only allowed providers', () => {
    const out = JSON.parse(fs.readFileSync(path.join(dir, 'candidates.json'), 'utf8')) as { provider_type: string }[];
    expect(out.length).toBe(records.filter(providerAllowed).length);
    for (const c of out) expect(ALLOWED_PROVIDER_TYPES).toContain(c.provider_type);
  });
});
