import { describe, expect, it } from 'vitest';
import { assess, distribute, parseConditions, type ConditionSet } from '@/lib/conditions';
import type { AssistanceProfile, MatchRule } from '@/lib/gov-matching';
import { recommend, type ReaderProfile } from '@/lib/insights';
import posts from '../fixtures/phase1-opportunities.json';
import acceptance from '../fixtures/phase1-acceptance.json';

const today = new Date('2026-12-10T12:00:00+08:00');
const rule = (field: string, op: MatchRule['op'], value: MatchRule['value']): MatchRule => ({ field, op, value, quote: 'stated' });
const set = (match: 'all' | 'any', ...rules: MatchRule[]): ConditionSet => ({ match: 'all', groups: [{ match, rules }] });
const outcome = (c: ConditionSet | null, p: AssistanceProfile) => assess({ conditions: c }, p, today).outcome;

describe('provider conditions', () => {
  it('evaluates paid-up capital and yearly sales between two bounds', () => {
    const capital = set('all', rule('paid_up_capital_min', 'gte', 50_000), rule('paid_up_capital_max', 'lte', 500_000));
    expect(outcome(capital, { paid_up_capital: 50_000 })).toBe('match');
    expect(outcome(capital, { paid_up_capital: 500_000 })).toBe('match');
    expect(outcome(capital, { paid_up_capital: 49_999 })).toBe('no_match');
    expect(outcome(capital, { paid_up_capital: 200_000 })).toBe('match');
    expect(outcome(capital, { paid_up_capital: 600_000 })).toBe('no_match');
    expect(outcome(capital, {})).toBe('incomplete');
    expect(assess({ conditions: capital }, {}, today).rules.map((r) => r.status)).toEqual(['unknown', 'unknown']);

    const sales = set('all', rule('annual_turnover_min', 'gte', 100_000), rule('annual_turnover_max', 'lte', 1_000_000));
    expect(outcome(sales, { annual_turnover: 100_000 })).toBe('match');
    expect(outcome(sales, { annual_turnover: 1_000_000 })).toBe('match');
    expect(outcome(sales, { annual_turnover: 99_999 })).toBe('no_match');
    expect(outcome(sales, { annual_turnover: 1_000_001 })).toBe('no_match');
    expect(outcome(sales, {})).toBe('incomplete');
    expect(assess({ conditions: sales }, {}, today).rules.map((r) => r.status)).toEqual(['unknown', 'unknown']);
  });

  it('stores each bound under its own key and still reads rules saved with the old shared key', () => {
    const both = (field: string, lo: string, hi: string) =>
      parseConditions(JSON.stringify(set('all', rule(lo, 'gte', 1), rule(hi, 'lte', 9))))?.groups[0].rules.map((r) => r.field) ?? [field];
    expect(both('capital', 'paid_up_capital_min', 'paid_up_capital_max')).toEqual(['paid_up_capital_min', 'paid_up_capital_max']);
    expect(both('sales', 'annual_turnover_min', 'annual_turnover_max')).toEqual(['annual_turnover_min', 'annual_turnover_max']);
    // Saved before the fix: one key for both bounds.
    expect(both('capital', 'paid_up_capital_min', 'paid_up_capital_min')).toEqual(['paid_up_capital_min', 'paid_up_capital_max']);
    expect(both('sales', 'annual_turnover_max', 'annual_turnover_max')).toEqual(['annual_turnover_min', 'annual_turnover_max']);
    // A key paired with the wrong bound is still refused.
    expect(parseConditions(JSON.stringify(set('all', rule('paid_up_capital_max', 'gte', 1))))).toBeUndefined();
  });

  it('never counts a missing answer as met', () => {
    expect(outcome(set('all', rule('paid_up_capital_min', 'gte', 1)), {})).toBe('incomplete');
    expect(outcome(set('any', rule('halal', 'in', ['certified']), rule('chamber', 'in', ['fmm'])), { halal: 'applying' })).toBe('incomplete');
  });

  it('combines AND and OR, inside a group and between groups', () => {
    const both = set('all', rule('state', 'in', ['Selangor']), rule('employees_min', 'gte', 5));
    expect(outcome(both, { state: 'selangor', employees: 5 })).toBe('match');
    expect(outcome(both, { state: 'Selangor', employees: 4 })).toBe('no_match');
    expect(outcome(both, { employees: 4 })).toBe('no_match'); // one failed condition settles an AND
    const either: ConditionSet = { match: 'any', groups: [{ match: 'all', rules: [rule('state', 'in', ['Kedah'])] }, { match: 'all', rules: [rule('sector', 'in', ['agriculture'])] }] };
    expect(outcome(either, { state: 'Johor', industries: ['agriculture'] })).toBe('match');
    expect(outcome(either, { state: 'Johor', industries: ['retail-shop'] })).toBe('no_match');
    expect(outcome(either, { state: 'Johor' })).toBe('incomplete');
  });

  it('compares dates of incorporation and years in operation', () => {
    const since = set('all', rule('incorporated_on', 'lte', '2023-12-31'));
    expect(outcome(since, { incorporated_on: '2023-12-31' })).toBe('match');
    expect(outcome(since, { incorporated_on: '2024-01-01' })).toBe('no_match');
    const years = set('all', rule('years_operating_min', 'gte', 3));
    expect(outcome(years, { incorporated_on: '2023-12-10' })).toBe('match');
    expect(outcome(years, { incorporated_on: '2023-12-11' })).toBe('no_match');
  });

  it('checks online selling, chambers and target countries', () => {
    const c = set('all', rule('selling_platform', 'in', ['shopee']), rule('chamber', 'in', ['fmm']), rule('target_market', 'in', ['IN']), rule('country_of_incorporation', 'in', ['MY']));
    const p = { selling_platforms: ['shopee'], chambers: ['fmm'], target_markets: ['IN', 'AE'], country_of_incorporation: 'MY' };
    expect(outcome(c, p)).toBe('match');
    expect(outcome(c, { ...p, selling_platforms: [], sells_online: false })).toBe('no_match');
    expect(outcome(c, { ...p, chambers: [] })).toBe('incomplete');
  });

  it('keeps a condition only the provider can judge from excluding anyone', () => {
    expect(outcome(set('all', { field: 'note', op: 'note', quote: 'The provider decides.' }), {})).toBe('match');
  });

  it('treats the editor industry limit with the same care', () => {
    expect(assess({ sectors: ['manufacturing'] }, {}, today)).toMatchObject({ outcome: 'incomplete', missing: ['sector'], targeted: true });
    expect(assess({}, {}, today)).toMatchObject({ outcome: 'match', targeted: false });
  });

  it('refuses a half-filled or invented condition', () => {
    expect(parseConditions('')).toBeNull();
    expect(parseConditions('{')).toBeUndefined();
    for (const bad of [rule('sector', 'in', []), rule('paid_up_capital_min', 'gte', undefined), rule('favourite_colour', 'in', ['red']), { ...rule('state', 'in', ['Johor']), quote: '' }]) {
      expect(parseConditions(JSON.stringify(set('all', bad)))).toBeUndefined();
    }
  });

  it('accepts every prepared opportunity as the editor would save it', () => {
    for (const p of posts.posts) if (p.conditions) expect(parseConditions(JSON.stringify(p.conditions)), p.key).toBeTruthy();
  });

  it('gives the results worked out beforehand for the controlled businesses', () => {
    for (const post of posts.posts) {
      for (const b of acceptance.profiles) {
        const profile: AssistanceProfile = { ...(b.assist ?? {}), sector: b.category, state: b.state, registration: b.registration };
        const want = (acceptance.expected as Record<string, Record<string, string>>)[post.key]![b.key];
        expect(assess({ conditions: post.conditions as ConditionSet | null }, profile, today).outcome, `${post.key} / ${b.key}`).toBe(want);
      }
    }
  });

  it('counts businesses without exposing them and notifies only matching members', () => {
    const c = set('all', rule('state', 'in', ['Johor']));
    const d = distribute({ conditions: c }, [
      { org_id: 'a', users: ['u1', 'u2'], profile: { state: 'Johor' } },
      { org_id: 'b', users: ['u3'], profile: { state: 'Perak' } },
      { org_id: 'c', users: ['u4'], profile: {} },
    ], today);
    expect(d).toEqual({ matched: 1, incomplete: 1, notMatched: 1, users: ['u1', 'u2'], missing: { state: 1 } });
  });

  it('recommends an item only when no stated condition is broken, and says when details are missing', () => {
    const item = (conditions: ConditionSet) => ({ id: 'x', category: 'training' as const, sectors: [], states: [], conditions });
    const reader: ReaderProfile = { sectors: [], state: null, interests: [], markets: [], follows: [], facts: { state: 'Johor' } };
    expect(recommend([item(set('all', rule('state', 'in', ['Johor'])))], reader, '2026-12-10')[0]?.reasons).toContain('conditions');
    expect(recommend([item(set('all', rule('state', 'in', ['Perak'])))], reader, '2026-12-10')).toHaveLength(0);
    expect(recommend([item(set('all', rule('halal', 'in', ['certified'])))], reader, '2026-12-10')[0]?.reasons).toEqual(['check']);
  });
});
