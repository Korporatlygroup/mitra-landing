import { describe, expect, it } from 'vitest';
import { matchProgramme, type MatchProgramme } from '@/lib/gov-matching';
import { relevance, type RelevanceProgramme } from '@/lib/gov-relevance';

const today = new Date('2026-12-14T00:00:00Z');
const base: MatchProgramme = {
  verification_status: 'verified', application_status: 'unknown', is_stale: false, funding_type: 'grant',
  data: { rules: [{ field: 'state', op: 'in', value: ['Johor'], quote: 'Johor only' }] },
};
const label = (p: Partial<MatchProgramme>, state: string | null = 'Johor') => matchProgramme({ ...base, ...p }, { state }, today).label;

describe('programme outcomes', () => {
  it('gives each situation its own outcome', () => {
    expect(label({})).toBe('potential_match');
    expect(label({}, 'Kedah')).toBe('known_requirement_not_met');
    expect(label({}, null)).toBe('more_information_needed');
    expect(label({ application_status: 'closed' })).toBe('unavailable');
    expect(label({ closes_on: '2026-12-13' })).toBe('unavailable');
    expect(label({ closes_on: '2026-12-14' })).toBe('potential_match');
    expect(label({ data: { rules: [] } })).toBe('requirements_not_documented');
  });

  // Why every production programme read "cannot assess": a lapsed check overrides perfectly matching answers.
  it('never claims a match on a lapsed or unverified check, however well the answers fit', () => {
    expect(label({ is_stale: true })).toBe('unconfirmed_programme');
    expect(label({ verification_status: 'pending_review' })).toBe('unconfirmed_programme');
    const stale: RelevanceProgramme = { ...base, is_stale: true };
    const match = matchProgramme(stale, { state: 'Johor' }, today);
    expect(relevance(stale, { state: 'Johor' }, match, today).group).not.toBe('matches');
  });

  it('says closed, not "cannot assess", for a closed programme whose check has lapsed', () => {
    expect(label({ application_status: 'closed', is_stale: true })).toBe('unavailable');
  });
});
