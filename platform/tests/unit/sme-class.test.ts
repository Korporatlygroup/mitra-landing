import { describe, expect, it } from 'vitest';
import { classifyByTurnover, smeSectorOf } from '@/lib/sme-class';

describe('classifyByTurnover', () => {
  it.each([
    [0, 'micro'], [299_999, 'micro'], [300_000, 'small'],
    [14_999_999, 'small'], [15_000_000, 'medium'], [50_000_000, 'medium'], [50_000_001, 'above'],
  ] as const)('manufacturing %i is %s', (n, c) => expect(classifyByTurnover(n, 'manufacturing')).toBe(c));
  it.each([
    [0, 'micro'], [299_999, 'micro'], [300_000, 'small'],
    [2_999_999, 'small'], [3_000_000, 'medium'], [20_000_000, 'medium'], [20_000_001, 'above'],
  ] as const)('services %i is %s', (n, c) => expect(classifyByTurnover(n, 'services')).toBe(c));
  it('never guesses from missing or invalid input', () => {
    for (const v of [null, undefined, -1, NaN, Infinity]) expect(classifyByTurnover(v as number, 'services')).toBeNull();
  });
  it('uses the manufacturing row only for manufacturing activity', () => {
    expect(smeSectorOf(['manufacturing'])).toBe('manufacturing');
    expect(smeSectorOf(['food-beverage', 'retail-shop'])).toBe('services');
    expect(smeSectorOf(null)).toBe('services');
  });
});
