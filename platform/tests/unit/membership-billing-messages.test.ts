import { describe, expect, it } from 'vitest';
import en from '../../messages/membership/en.json';
import ms from '../../messages/membership/ms.json';
import ta from '../../messages/membership/ta.json';
import zh from '../../messages/membership/zh-Hans.json';
import { MEMBERSHIP_PLANS } from '@/lib/membership/plans';
import { loadMembershipBilling } from '@/lib/membership/load';

const keys = (o: { membershipBilling: Record<string, string> }) => Object.keys(o.membershipBilling).sort();

describe('membership billing UI contract', () => {
  it('has the same keys in en, ms, ta and zh-Hans, none empty', () => {
    for (const l of [ms, ta, zh]) expect(keys(l)).toEqual(keys(en));
    for (const l of [en, ms, ta, zh]) for (const v of Object.values(l.membershipBilling)) expect(v.trim()).not.toBe('');
  });
  it('keeps the agreed prices', () => {
    expect(MEMBERSHIP_PLANS.founding).toMatchObject({ betaAnnual: 0, annual: 99, currency: 'MYR' });
    expect(MEMBERSHIP_PLANS.standard.annual).toBe(399);
  });
  it('never returns fake billing data until the backend is wired', async () => {
    expect(await loadMembershipBilling('00000000-0000-0000-0000-000000000000')).toBeNull();
  });
});
