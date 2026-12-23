import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { matchProgramme, type AssistanceProfile } from '@/lib/gov-matching';
import { rankRelevant, relevance, toProgramme, type OpportunityAttrs } from '@/lib/gov-relevance';
import { providerAllowed, toCandidate } from '../../scripts/opportunity-candidates.mjs';

/**
 * The ten business scenarios against the RESEARCHED records, treated as if an editor had approved them as written. This
 * measures what the catalogue can answer, which is a different question from whether the matcher is correct (gov-relevance.test.ts).
 * Set CATALOGUE_REPORT=1 to rewrite docs/opportunity-matching/catalogue-evaluation.md.
 */
const root = path.join(import.meta.dirname, '..', '..', 'docs');
// Only records a candidate may be made from (government agencies and government-backed banks).
const records = (JSON.parse(fs.readFileSync(path.join(root, 'opportunity-research', 'opportunities.json'), 'utf8')) as Record<string, unknown>[]).filter(providerAllowed);
const TODAY = new Date('2026-12-10T00:00:00Z');
const MY: AssistanceProfile = { citizenship: 'malaysian', community: 'indian', registration: 'registered', business_size: 'micro', state: 'Selangor' };

const SCENARIOS: [string, AssistanceProfile][] = [
  ['Agropreneur, equipment, RM30,000', { ...MY, sector: 'agriculture', years_operating: 4, interests: ['equipment'], funding_amount: 30000 }],
  ['Grocery store, working capital', { ...MY, sector: 'retail-shop', years_operating: 5, interests: ['working_capital'] }],
  ['Restaurant, equipment and renovation', { ...MY, sector: 'food-beverage', years_operating: 4, interests: ['equipment', 'renovation'] }],
  ['Manufacturer, machinery, RM200,000', { ...MY, business_size: 'small', sector: 'manufacturing', years_operating: 6, interests: ['machinery'], funding_amount: 200000 }],
  ['Online retailer, digitalisation', { ...MY, sector: 'retail-shop', years_operating: 3, interests: ['digitalisation'] }],
  ['Beauty business, training', { ...MY, sector: 'beauty-wellness', years_operating: 3, interests: ['training'] }],
  ['Startup, non-repayable grants', { ...MY, sector: 'tech-digital', years_operating: 1, interests: ['grants'] }],
  ['Exporter, trade opportunities', { ...MY, business_size: 'small', sector: 'food-beverage', years_operating: 8, interests: ['export', 'events'], target_markets: ['IN', 'AE'] }],
  ['Incomplete profile, equipment', { interests: ['equipment'] }],
  ['Not a Malaysian citizen, equipment', { ...MY, citizenship: 'other', sector: 'food-beverage', interests: ['equipment'] }],
];

function run(profile: AssistanceProfile) {
  const items = records.map((r) => {
    const c = toCandidate(r) as Record<string, unknown> & { name: string; rules?: never[]; sectors?: string[]; states?: string[] };
    const programme = toProgramme({
      verification_status: 'verified', application_status: c.application_status as string, is_stale: false, funding_type: c.funding_type as string,
      closes_on: c.closes_on as string | undefined, info_url: c.info_url as string, rules: c.rules, sectors: c.sectors, states: c.states,
      amount_min: c.amount_min as string | undefined, amount_max: c.amount_max as string | undefined, attrs: c as OpportunityAttrs,
    });
    const match = matchProgramme(programme, profile);
    return { c, programme, match, relevance: relevance(programme, profile, match, TODAY) };
  });
  return rankRelevant(items.filter((i) => i.relevance.group !== 'none'), TODAY);
}

describe('researched catalogue', () => {
  const results = SCENARIOS.map(([name, profile]) => ({ name, profile, ranked: run(profile) }));

  it('never offers a closed record, and money matches state the purpose asked for', () => {
    for (const { profile, ranked } of results)
      for (const r of ranked) {
        expect(r.c.application_status).not.toBe('closed');
        const wanted = (profile.interests ?? []).filter((i) => !['grants', 'financing', 'events', 'training'].includes(i));
        if (r.relevance.group === 'matches' && wanted.length && ['grant', 'subsidy', 'financing'].includes(r.c.funding_type as string))
          expect(((r.c.funding_purposes as string[]) ?? []).some((x) => wanted.includes(x))).toBe(true);
      }
  });

  it('writes the evaluation report when asked', () => {
    if (!process.env.CATALOGUE_REPORT) return;
    const line = (r: ReturnType<typeof run>[number]) =>
      `| ${r.c.name} | ${r.c.opportunity_type} | ${r.c.application_status} | ${r.c.repayment_required === true ? 'repayable' : r.c.repayment_required === false ? 'not repayable' : 'not stated'} | ${r.match.label.replaceAll('_', ' ')} | ${r.relevance.reasons.map((x) => x.code.replaceAll('_', ' ')).join(', ')} | ${r.c.info_url} |`;
    const md = ['# Scenario results against the researched catalogue (not published)', '', `${records.length} records, evaluated as of 2026-12-10.`, '',
      ...results.flatMap(({ name, ranked }) => {
        const m = ranked.filter((r) => r.relevance.group === 'matches');
        return [`## ${name}`, '', `Matches: ${m.length} (${m.filter((r) => r.c.application_status === 'open').length} stated open). Alternatives: ${ranked.length - m.length}.`, '',
          ...(m.length ? ['| Opportunity | Type | Status | Repayment | Eligibility check | Why | Source |', '|---|---|---|---|---|---|---|', ...m.slice(0, 8).map(line), ''] : ['No record states it covers this need.', ''])];
      })].join('\n');
    fs.writeFileSync(path.join(root, 'opportunity-matching', 'catalogue-evaluation.md'), md);
  });
});
