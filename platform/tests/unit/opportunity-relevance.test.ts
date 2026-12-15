import { describe, expect, it } from 'vitest';
import { opportunityRelevance } from '@/lib/opportunity-relevance';

describe('opportunity discovery relevance', () => {
  it('uses stated industry, market and interests without making an eligibility claim', () => {
    expect(opportunityRelevance({ kind: 'event', country: 'IN', sectors: ['manufacturing'], title: 'Trade fair' },
      { sector: 'manufacturing', target_markets: ['IN'], interests: ['events'] })).toEqual({ score: 11, reasons: ['industry', 'market', 'interest'] });
  });
  it('does not assume a match for an empty profile', () => {
    expect(opportunityRelevance({ kind: 'tender', country: 'MY', sectors: ['construction'], title: 'Tender' }, {}).score).toBe(0);
  });
});
