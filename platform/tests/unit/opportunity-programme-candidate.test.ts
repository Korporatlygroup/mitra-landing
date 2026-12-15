import { describe, expect, it } from 'vitest';
import { researchProgrammeCandidate } from '@/lib/opportunity-programme-candidate';

const base = { official_name: 'Example Business Grant', official_programme_url: 'https://agency.gov.my/programme',
  availability_status: 'Active and accepting applications', programme_type: 'Grants', categories: ['Grants'],
  minimum_amount: 1000, maximum_amount: 5000, closes_on: '2027-01-31' };

describe('research programme proposals', () => {
  it('carries reviewed facts, but never turns summaries into machine eligibility rules', () => {
    const candidate = researchProgrammeCandidate(base, [{ rule_id: 'r1', payload: { rule_type: 'mandatory', explanation: 'Registered in Malaysia', verification_status: 'Official source cited' } }], new Date('2026-12-15'));
    expect(candidate).toMatchObject({ funding_type: 'grant', category: 'grants_funding', amount_min: '1000', amount_max: '5000', currency: 'MYR', rules: [] });
    expect(candidate?.terms).toEqual([{ label: 'Research summary — mandatory; confirm with agency', text: 'Registered in Malaysia' }]);
  });
  it('preserves closed and unknown informational listings without claiming eligibility', () => {
    expect(researchProgrammeCandidate({ ...base, closes_on: '2026-01-01' }, [], new Date('2026-12-15'))?.application_status).toBe('closed');
    expect(researchProgrammeCandidate({ ...base, availability_status: 'Unverified' }, [], new Date('2026-12-15'))?.application_status).toBe('unknown');
    expect(researchProgrammeCandidate({ ...base, availability_status: 'Closed' }, [], new Date('2026-12-15'))?.application_status).toBe('closed');
  });
});
