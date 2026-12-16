import { describe, expect, it } from 'vitest';
import { assess, type ConditionSet } from '@/lib/conditions';
import type { AssistanceProfile, MatchRule } from '@/lib/gov-matching';

// TEKUN SPUMI conditions as an editor would enter them; evaluated by the real assess(), no mocks.
const today = new Date('2026-12-16T12:00:00+08:00');
const rule = (field: string, op: MatchRule['op'], value: MatchRule['value'], quote: string): MatchRule => ({ field, op, value, quote });
const SPUMI: ConditionSet = {
  match: 'all',
  groups: [
    {
      match: 'all',
      rules: [
        rule('community', 'in', ['indian'], 'Masyarakat India dan Warganegara Malaysia'),
        rule('citizenship', 'in', ['malaysian'], '...dan Warganegara Malaysia'),
        rule('age_min', 'gte', 18, 'Berumur 18 - 65 tahun'),
        rule('age_max', 'lte', 65, 'Berumur 18 - 65 tahun'),
        rule('paid_up_capital_max', 'lte', 300_000, 'Had modal berbayar tidak melebihi RM300,000'),
      ],
    },
  ],
};

const run = (label: string, p: AssistanceProfile) => {
  const a = assess({ conditions: SPUMI }, p, today);
  console.log(
    `\n${label}\n  outcome: ${a.outcome}\n` +
      a.rules.map((r) => `  ${r.status.padEnd(8)} ${r.rule.field} ${r.rule.op} ${JSON.stringify(r.rule.value)}`).join('\n') +
      `\n  missing: ${a.missing.length ? a.missing.join(', ') : '(none)'}`,
  );
  return a;
};

describe('TEKUN SPUMI conditions', () => {
  it('1. Indian, Malaysian, age 35, capital 50,000 is a match', () => {
    const a = run('Case 1: Indian, Malaysian, 35, RM50,000', { community: 'indian', citizenship: 'malaysian', owner_age: 35, paid_up_capital: 50_000 });
    expect(a.outcome).toBe('match');
    expect(a.rules.every((r) => r.status === 'met')).toBe(true);
  });

  it('2. Bumiputera is not a match, and community is the unmet rule', () => {
    const a = run('Case 2: Bumiputera, Malaysian, 35, RM50,000', { community: 'bumiputera', citizenship: 'malaysian', owner_age: 35, paid_up_capital: 50_000 });
    expect(a.outcome).toBe('no_match');
    expect(a.rules.filter((r) => r.status === 'not_met').map((r) => r.rule.field)).toEqual(['community']);
  });

  it('3. Missing citizenship and capital needs more information', () => {
    const a = run('Case 3: Indian, 35, no citizenship, no capital', { community: 'indian', owner_age: 35 });
    expect(a.outcome).toBe('incomplete');
    expect([...a.missing].sort()).toEqual(['citizenship', 'paid_up_capital']);
  });
});
