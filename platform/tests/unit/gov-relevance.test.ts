import { describe, expect, it } from 'vitest';
import { matchProgramme, type AssistanceProfile } from '@/lib/gov-matching';
import { rankRelevant, relevance, type RelevanceProgramme } from '@/lib/gov-relevance';

/**
 * Controlled fixtures (none of these programmes is real). The expected answers below were written from the published-style
 * conditions of each fixture and the stated business need, before looking at what the matcher returns.
 */
const TODAY = new Date('2026-12-10T00:00:00Z');
const base: RelevanceProgramme = { verification_status: 'verified', application_status: 'open', is_stale: false, funding_type: 'grant', data: { rules: [] }, sectors: [], states: [] };
const rule = (field: string, op: 'eq' | 'in' | 'gte' | 'lte', value: string | number | string[]) => ({ field, op, value, quote: `${field} ${op} ${value}` });
const make = (over: Partial<RelevanceProgramme>): RelevanceProgramme => ({ ...base, ...over });

const CATALOGUE: Record<string, RelevanceProgramme> = {
  equipmentGrant: make({ amount_max: 50000, data: { rules: [rule('citizenship', 'eq', 'malaysian')] }, attrs: { opportunity_type: 'grant', funding_purposes: ['equipment', 'machinery'], repayment_required: false } }),
  workingCapitalLoan: make({ funding_type: 'financing', amount_min: 1000, amount_max: 100000, data: { rules: [rule('registration', 'in', ['registered'])] }, attrs: { opportunity_type: 'government_financing', funding_purposes: ['working_capital', 'equipment'], repayment_required: true } }),
  renovationLoan: make({ funding_type: 'financing', data: { rules: [rule('years_operating_min', 'gte', 2)] }, attrs: { opportunity_type: 'bank_financing', funding_purposes: ['renovation'], repayment_required: true } }),
  machineryFinance: make({ funding_type: 'financing', sectors: ['manufacturing'], amount_min: 50000, amount_max: 5000000, data: { rules: [rule('years_operating_min', 'gte', 3)] }, attrs: { opportunity_type: 'bank_financing', funding_purposes: ['machinery'], repayment_required: true } }),
  digitalGrant: make({ data: { rules: [rule('business_size', 'in', ['micro', 'small'])] }, attrs: { opportunity_type: 'digitalisation', funding_purposes: ['digitalisation'] } }),
  startupGrant: make({ data: { rules: [rule('years_operating_max', 'lte', 3)] }, attrs: { opportunity_type: 'grant', funding_purposes: ['equipment', 'marketing'], repayment_required: false } }),
  generalFinancing: make({ funding_type: 'financing', data: { rules: [rule('citizenship', 'eq', 'malaysian')] }, attrs: { opportunity_type: 'government_financing', repayment_required: true } }),
  beautyTraining: make({ funding_type: 'training', sectors: ['beauty-wellness'], data: { rules: [] }, attrs: { opportunity_type: 'training', funding_purposes: ['training'] } }),
  agriAiTraining: make({ funding_type: 'training', sectors: ['agriculture'], data: { rules: [] }, attrs: { opportunity_type: 'training', funding_purposes: ['training', 'marketing', 'ai_adoption'] } }),
  halalExpo: make({ funding_type: 'other', sectors: ['food-beverage', 'agriculture'], data: { rules: [] }, attrs: { opportunity_type: 'trade_fair', event_location: 'Kuala Lumpur' } }),
  bengaluruAgriFair: make({ funding_type: 'other', sectors: ['agriculture'], data: { rules: [] }, attrs: { opportunity_type: 'trade_fair', target_markets: ['IN'], event_location: 'Bengaluru' } }),
  exportMission: make({ funding_type: 'other', data: { rules: [rule('years_operating_min', 'gte', 3)] }, attrs: { opportunity_type: 'export', funding_purposes: ['export'], target_markets: ['AE', 'IN'] } }),
  closedGrant: make({ closes_on: '2026-10-01', application_status: 'open', attrs: { funding_purposes: ['equipment'] } }),
  staleGrant: make({ is_stale: true, data: { rules: [rule('citizenship', 'eq', 'malaysian')] }, attrs: { funding_purposes: ['equipment'] } }),
  ngoGrant: make({ beneficiary_type: 'organisation', attrs: { funding_purposes: ['equipment'] } }),
  sabahOnly: make({ states: ['Sabah'], attrs: { funding_purposes: ['equipment'] } }),
};

function run(profile: AssistanceProfile) {
  const items = Object.entries(CATALOGUE).map(([name, programme]) => {
    const match = matchProgramme(programme, profile);
    return { name, programme, match, relevance: relevance(programme, profile, match, TODAY) };
  });
  const ranked = rankRelevant(items.filter((i) => i.relevance.group !== 'none'), TODAY);
  const group = (g: string) => ranked.filter((i) => i.relevance.group === g).map((i) => i.name);
  return { matches: group('matches'), alternatives: group('alternative'), get: (n: string) => items.find((i) => i.name === n)! };
}

const MY: AssistanceProfile = { citizenship: 'malaysian', registration: 'registered', business_size: 'micro', state: 'Selangor' };
const agri: AssistanceProfile = { ...MY, sector: 'agriculture', years_operating: 4, interests: ['equipment'], funding_amount: 30000 };

describe('internal acceptance scenarios', () => {
  it('1. agropreneur seeking equipment funding: only confirmed equipment money is a match; unrelated training is not offered as funding', () => {
    const r = run(agri);
    expect(r.matches.sort()).toEqual(['equipmentGrant', 'startupGrant', 'workingCapitalLoan'].filter((n) => n !== 'startupGrant').sort());
    expect(r.matches).not.toContain('agriAiTraining');
    expect(r.matches.concat(r.alternatives)).not.toContain('exportMission');
    expect(r.alternatives).toEqual(expect.arrayContaining(['generalFinancing', 'agriAiTraining', 'staleGrant']));
    expect(r.get('startupGrant').match.label).toBe('known_requirement_not_met');
    for (const n of ['closedGrant', 'ngoGrant', 'sabahOnly', 'beautyTraining', 'renovationLoan', 'machineryFinance', 'digitalGrant']) expect(r.matches.concat(r.alternatives)).not.toContain(n);
    expect(r.get('equipmentGrant').relevance.reasons.map((x) => x.code)).toEqual(expect.arrayContaining(['purpose', 'general', 'amount_fits']));
    expect(r.get('generalFinancing').relevance.reasons.map((x) => x.code)).toContain('purpose_unstated');
  });

  it('2. grocery store seeking working capital: gets repayable financing, never presented as a grant', () => {
    const r = run({ ...MY, sector: 'retail-shop', years_operating: 5, interests: ['working_capital'] });
    expect(r.matches).toEqual(['workingCapitalLoan']);
    expect(r.get('workingCapitalLoan').programme.attrs?.repayment_required).toBe(true);
    expect(r.alternatives).toContain('generalFinancing');
  });

  it('3. restaurant seeking equipment and renovation', () => {
    const r = run({ ...MY, sector: 'food-beverage', years_operating: 4, interests: ['equipment', 'renovation'] });
    expect(r.matches.sort()).toEqual(['equipmentGrant', 'renovationLoan', 'workingCapitalLoan']);
  });

  it('4. manufacturer seeking machinery financing: amount outside the published range is not a match', () => {
    const p = { ...MY, sector: 'manufacturing', years_operating: 6, interests: ['machinery'], funding_amount: 200000 };
    const r = run(p);
    expect(r.matches).toEqual(['machineryFinance']);
    expect(r.alternatives).toContain('equipmentGrant');
    expect(r.get('equipmentGrant').relevance.reasons.map((x) => x.code)).toContain('amount_above_max');
  });

  it('5. online retailer seeking digitalisation', () => {
    expect(run({ ...MY, sector: 'retail-shop', interests: ['digitalisation'] }).matches).toEqual(['digitalGrant']);
  });

  it('6. beauty business seeking training: its industry training, not agriculture training', () => {
    const r = run({ ...MY, sector: 'beauty-wellness', interests: ['training'] });
    expect(r.matches).toEqual(['beautyTraining']);
    expect(r.alternatives).not.toContain('agriAiTraining');
  });

  it('7. startup seeking non-repayable grants', () => {
    const r = run({ ...MY, sector: 'tech-digital', years_operating: 1, interests: ['grants'] });
    expect(r.matches).not.toContain('workingCapitalLoan');
    expect(r.matches).not.toContain('generalFinancing');
  });

  it('8. established exporter: international opportunities matched by the markets it chose', () => {
    const r = run({ ...MY, sector: 'food-beverage', years_operating: 8, interests: ['export', 'events'], target_markets: ['MY', 'IN'] });
    expect(r.matches).toEqual(expect.arrayContaining(['exportMission', 'halalExpo']));
    expect(r.matches).not.toContain('bengaluruAgriFair'); // another industry
  });

  it('9. incomplete profile: asks for what is missing and rules nothing out', () => {
    const r = run({ interests: ['equipment'] });
    expect(r.get('equipmentGrant').match.label).toBe('more_information_needed');
    expect(r.get('equipmentGrant').match.missing).toEqual(['citizenship']);
    expect(r.matches).toContain('equipmentGrant');
  });

  it('10. a business that fails a published requirement is not recommended that programme', () => {
    const r = run({ ...MY, citizenship: 'other', interests: ['equipment'] });
    expect(r.get('equipmentGrant').match.label).toBe('known_requirement_not_met');
    expect(r.matches.concat(r.alternatives)).not.toContain('equipmentGrant');
  });
});

describe("management's agropreneur example and variations", () => {
  const p: AssistanceProfile = { ...MY, sector: 'agriculture', years_operating: 4, interests: ['events', 'training', 'financing'], target_markets: ['IN'] };

  it('shows the domestic and international fairs, the industry training and general finance', () => {
    const r = run(p);
    expect(r.matches).toEqual(expect.arrayContaining(['halalExpo', 'bengaluruAgriFair', 'agriAiTraining', 'generalFinancing']));
    expect(r.matches.indexOf('bengaluruAgriFair')).toBeLessThan(r.matches.indexOf('halalExpo'));
  });

  it('changes with location, business age, interests and markets', () => {
    expect(run({ ...p, state: 'Sabah', interests: ['equipment'] }).matches).toContain('sabahOnly');
    expect(run({ ...p, years_operating: 2, interests: ['export'] }).get('exportMission').relevance.group).toBe('none');
    expect(run({ ...p, interests: ['equipment'] }).matches).not.toContain('generalFinancing');
    expect(run({ ...p, interests: [], target_markets: [] }).matches).toContain('halalExpo');
    expect(run({ ...p, interests: [], target_markets: [] }).alternatives).toContain('generalFinancing'); // general finance stays visible
  });
});

describe('relevance: narrow, restricted and guarantee items are never direct matches', () => {
  const base = { verification_status: 'verified', application_status: 'open', is_stale: false, funding_type: 'financing', data: { rules: [] } };
  const run = (attrs: Record<string, unknown>, interests: string[], extra: Record<string, unknown> = {}) => {
    const p = { ...base, ...extra, attrs };
    const profile = { interests, sector: 'food-beverage' } as never;
    return relevance(p, profile, matchProgramme(p, profile), new Date('2026-12-10'));
  };
  it('does not recommend an export-only item to someone with other needs', () => {
    expect(run({ focus: ['export'], funding_purposes: ['marketing'] }, ['grants'], { funding_type: 'grant' }).group).toBe('none');
    expect(run({ focus: ['export'], funding_purposes: ['export'] }, ['export']).group).toBe('matches');
  });
  it('shows a digital-only facility to an equipment seeker only as an alternative, with the reason', () => {
    const r = run({ focus: ['digitalisation'], funding_purposes: ['equipment'] }, ['equipment']);
    expect(r.group).toBe('alternative');
    expect(r.reasons).toContainEqual({ code: 'focus', values: ['digitalisation'] });
  });
  it('never assumes a restricted group and never calls a guarantee a direct match', () => {
    expect(run({ restricted_to: ['women'], funding_purposes: ['equipment'] }, ['equipment']).group).toBe('alternative');
    expect(run({ is_guarantee: true, funding_purposes: ['equipment'] }, ['equipment']).group).toBe('alternative');
  });
  it('says when applications are not confirmed open', () => {
    const r = run({ funding_purposes: ['equipment'] }, ['equipment'], { application_status: 'unknown' });
    expect(r.reasons).toContainEqual({ code: 'applications_not_confirmed' });
  });
});
