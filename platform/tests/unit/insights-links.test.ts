import { describe, expect, it } from 'vitest';
import { insightSectorsFor, isInsightSector } from '@/lib/insights-links';

describe('insightSectorsFor', () => {
  it('links food and drink and agriculture only', () => {
    expect(insightSectorsFor(['food-drink', 'food-drink', 'retail-trade', 'agriculture-fisheries'])).toEqual(['food-beverage', 'agriculture']);
    expect(insightSectorsFor(['travel-tourism', null, undefined])).toEqual([]);
  });
  it('validates the sector parameter', () => {
    expect(isInsightSector('agriculture')).toBe(true);
    expect(isInsightSector('x; drop')).toBe(false);
  });
});
