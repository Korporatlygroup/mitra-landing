/**
 * Business relevance: the second dimension next to eligibility (gov-matching.ts). Deterministic and explainable. It only
 * compares what the business owner chose with tags an editor recorded from the provider's own pages; nothing is inferred
 * from words in a description, and there is no score shown to anyone.
 */
import { rankMatches, type AssistanceProfile, type MatchProgramme, type MatchResult } from './gov-matching';

export const FUNDING_PURPOSES = ['equipment', 'machinery', 'working_capital', 'expansion', 'renovation', 'digitalisation', 'marketing', 'ai_adoption', 'training', 'export', 'import_sourcing'] as const;
export const INTERESTS = [...FUNDING_PURPOSES, 'grants', 'financing', 'events'] as const;
export const OPPORTUNITY_TYPES = ['grant', 'government_financing', 'bank_financing', 'subsidy', 'training', 'digitalisation', 'ai_adoption', 'seminar', 'trade_fair', 'export', 'sourcing', 'development_programme'] as const;
export const MARKETS = ['MY', 'IN', 'SG', 'ID', 'TH', 'VN', 'BN', 'CN', 'JP', 'KR', 'AE', 'SA', 'LK', 'GB', 'AU', 'US'] as const;
export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export interface OpportunityAttrs {
  opportunity_type?: string;
  funding_purposes?: string[];
  target_markets?: string[];
  event_location?: string;
  provider_country?: string;
  eligible_countries?: string[];
  repayment_required?: boolean;
  financing_rate?: string;
  fees?: string;
  published_on?: string;
  /** The money or help is only for this field (for example a digital-only facility, or an export-only grant). */
  focus?: string[];
  /** A group the provider limits it to that INOK does not ask about. It is never assumed either way. */
  restricted_to?: string[];
  is_guarantee?: boolean;
}

export interface RelevanceProgramme extends MatchProgramme {
  sectors?: string[];
  states?: string[];
  amount_min?: string | number | null;
  amount_max?: string | number | null;
  attrs?: OpportunityAttrs;
}

export type Reason =
  | { code: 'purpose'; values: string[] }
  | { code: 'focus' | 'restricted'; values: string[] }
  | { code: 'type'; values: string[] }
  | { code: 'industry'; values: string[] }
  | { code: 'state'; values: string[] }
  | { code: 'market'; values: string[] }
  | { code: 'general' | 'purpose_unstated' | 'amount_fits' | 'amount_above_max' | 'amount_below_min' | 'status_unconfirmed' | 'conditions_undocumented' | 'guarantee' | 'applications_not_confirmed' };

export interface Relevance {
  /** matches: answers what the business asked for. alternative: possibly useful, clearly labelled. none: not recommended. */
  group: 'matches' | 'alternative' | 'none';
  reasons: Reason[];
  weight: number;
}

const MONEY = new Set(['grant', 'subsidy', 'financing']);
const NOT_PURPOSE = new Set(['grants', 'financing', 'events']);
// Needs that training, seminars or fairs can answer.
const NOT_MONEY = new Set(['training', 'marketing', 'ai_adoption', 'digitalisation', 'export', 'import_sourcing']);
const both = (a: readonly string[] | undefined, b: readonly string[] | undefined) => (a ?? []).filter((v) => (b ?? []).includes(v));

export function relevance(p: RelevanceProgramme, profile: AssistanceProfile, match: MatchResult, today = new Date()): Relevance {
  const attrs = p.attrs ?? {};
  const closed = p.application_status === 'closed' || Boolean(p.closes_on && p.closes_on < today.toISOString().slice(0, 10));
  const none: Relevance = { group: 'none', reasons: [], weight: 0 };
  if (closed || match.label === 'known_requirement_not_met' || match.label === 'for_organisations') return none;

  const industries = [profile.sector, ...(profile.industries ?? [])].filter((v): v is string => Boolean(v));
  const sectors = p.sectors ?? [];
  const industryHit = both(sectors, industries);
  // A programme limited to other industries or states is not relevant. An unlimited one stays relevant to everyone.
  if (sectors.length > 0 && industries.length > 0 && industryHit.length === 0) return none;
  const states = p.states ?? [];
  if (states.length > 0 && profile.state && !states.includes(profile.state)) return none;

  const interests = profile.interests ?? [];
  const wanted = interests.filter((i) => !NOT_PURPOSE.has(i));
  const offered = attrs.funding_purposes ?? [];
  const purposeHit = both(offered, wanted);
  const money = MONEY.has(p.funding_type ?? '');
  const kind = attrs.opportunity_type;
  const typeHit = interests.filter(
    (i) =>
      (i === 'grants' && (p.funding_type === 'grant' || p.funding_type === 'subsidy')) ||
      (i === 'financing' && p.funding_type === 'financing') ||
      (i === 'events' && (kind === 'seminar' || kind === 'trade_fair')) ||
      (i === 'training' && (p.funding_type === 'training' || kind === 'training')),
  );
  // Domestic reach is the normal case, so only markets outside Malaysia count as an international interest.
  const marketHit = both(attrs.target_markets, (profile.target_markets ?? []).filter((m) => m !== 'MY'));

  // Limited to a field the business did not ask about: an export-only item is not recommended to someone with other needs.
  const focus = attrs.focus ?? [];
  const asksFocus = focus.some((f) => interests.includes(f) || (f === 'export' && (interests.includes('events') || marketHit.length > 0)));
  const outsideFocus = focus.length > 0 && interests.length > 0 && !asksFocus;
  if (outsideFocus && focus.includes('export')) return none;

  const reasons: Reason[] = [];
  if (purposeHit.length) reasons.push({ code: 'purpose', values: purposeHit });
  if (typeHit.length) reasons.push({ code: 'type', values: typeHit });
  if (industryHit.length) reasons.push({ code: 'industry', values: industryHit });
  if (states.length && profile.state) reasons.push({ code: 'state', values: [profile.state] });
  if (marketHit.length) reasons.push({ code: 'market', values: marketHit });
  if (!sectors.length && !states.length) reasons.push({ code: 'general' });

  const want = profile.funding_amount;
  let amountOut = false;
  if (money && typeof want === 'number' && want > 0) {
    const max = p.amount_max == null ? null : Number(p.amount_max);
    const min = p.amount_min == null ? null : Number(p.amount_min);
    if (max !== null && want > max) (amountOut = true), reasons.push({ code: 'amount_above_max' });
    else if (min !== null && want < min) (amountOut = true), reasons.push({ code: 'amount_below_min' });
    else if (max !== null || min !== null) reasons.push({ code: 'amount_fits' });
  }

  const moneyPurposeAsked = wanted.some((i) => i !== 'training');
  let group: Relevance['group'];
  if (money) {
    // Money is only "for" a need the provider actually states.
    if (moneyPurposeAsked && offered.length > 0 && purposeHit.length === 0) return none;
    if (moneyPurposeAsked && purposeHit.length === 0) reasons.push({ code: 'purpose_unstated' });
    group = purposeHit.length > 0 || (!moneyPurposeAsked && (typeHit.length > 0 || industryHit.length > 0)) ? 'matches' : 'alternative';
  } else {
    // Being in the same industry is enough only while the business has not said what it is looking for.
    group = purposeHit.length > 0 || typeHit.length > 0 || marketHit.length > 0 || (interests.length === 0 && industryHit.length > 0) ? 'matches' : 'alternative';
    // Someone looking only for money is not shown unrelated training or events, not even as an alternative.
    if (group === 'alternative' && industryHit.length === 0 && wanted.length > 0 && !wanted.some((i) => NOT_MONEY.has(i))) return none;
  }
  if (amountOut) group = 'alternative';
  // A narrower field, a restricted group and a guarantee are shown with the reason, never as a direct match.
  if (outsideFocus) (group = 'alternative'), reasons.push({ code: 'focus', values: focus });
  if (attrs.restricted_to?.length) (group = 'alternative'), reasons.push({ code: 'restricted', values: attrs.restricted_to });
  if (attrs.is_guarantee) (group = 'alternative'), reasons.push({ code: 'guarantee' });
  if (!closed && p.application_status !== 'open') reasons.push({ code: 'applications_not_confirmed' });
  if (match.label === 'unconfirmed_programme') (group = 'alternative'), reasons.push({ code: 'status_unconfirmed' });
  if (match.label === 'requirements_not_documented') reasons.push({ code: 'conditions_undocumented' });

  const weight = purposeHit.length * 8 + typeHit.length * 4 + industryHit.length * 3 + marketHit.length * 3;
  return { group, reasons, weight };
}

/** A catalogue row (public read model) in the shape both matchers take. */
export function toProgramme(p: {
  verification_status: string; application_status: string; is_stale: boolean; funding_type: string | null; closes_on?: string | null;
  beneficiary_type?: string | null; info_url?: string | null; rules?: RelevanceProgramme['data']['rules']; sectors?: string[]; states?: string[];
  amount_min?: string | number | null; amount_max?: string | number | null; attrs?: OpportunityAttrs;
}): RelevanceProgramme {
  return {
    verification_status: p.verification_status, application_status: p.application_status, is_stale: p.is_stale, funding_type: p.funding_type,
    closes_on: p.closes_on, beneficiary_type: p.beneficiary_type, info_url: p.info_url, data: { rules: p.rules }, sectors: p.sectors ?? [],
    states: p.states ?? [], amount_min: p.amount_min, amount_max: p.amount_max, attrs: p.attrs ?? {},
  };
}

/** Relevance first (what was asked for), then eligibility label, application status and deadline (rankMatches order). */
export function rankRelevant<T extends { match: MatchResult; programme: RelevanceProgramme; relevance: Relevance }>(items: T[], today = new Date()): T[] {
  return rankMatches(items, today).sort((a, b) => b.relevance.weight - a.relevance.weight);
}
