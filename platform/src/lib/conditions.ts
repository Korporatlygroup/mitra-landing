/**
 * Provider-stated conditions on an opportunity, and the one evaluator that decides who it is relevant to. The same function
 * drives the recommendations, the in-app notices, the digest filter and the editor's matching preview.
 * INOK distributes information: a "match" means the answers on the profile do not conflict with the conditions the provider
 * published. It is never an approval or a certification, and a missing answer never counts as meeting a condition.
 */
import { z } from 'zod';
import { evaluateRule, type AssistanceProfile, type MatchRule, type RuleStatus } from './gov-matching';
import { CHAMBERS, HALAL, INDUSTRIES, ONLINE_PRESENCE, SELLING_PLATFORMS } from './gov-ui';
import { INTERESTS, MARKETS } from './gov-relevance';
import { MY_STATES } from './schemas';

export type Combine = 'all' | 'any';
export interface ConditionGroup {
  match: Combine;
  rules: MatchRule[];
}
export interface ConditionSet {
  match: Combine;
  groups: ConditionGroup[];
}

export const MAX_GROUPS = 8;
export const MAX_RULES = 12;

/** What an editor can ask about. `numbers` and `date` offer "at least" / "at most"; choices offer "any of". */
export type FieldKind = { kind: 'choice'; options: readonly string[] } | { kind: 'number'; gte: string; lte: string } | { kind: 'date' } | { kind: 'note' };
export const FIELDS = {
  country_of_incorporation: { kind: 'choice', options: MARKETS },
  state_of_incorporation: { kind: 'choice', options: MY_STATES },
  state: { kind: 'choice', options: MY_STATES },
  incorporated_on: { kind: 'date' },
  years_operating: { kind: 'number', gte: 'years_operating_min', lte: 'years_operating_max' },
  sector: { kind: 'choice', options: INDUSTRIES },
  paid_up_capital: { kind: 'number', gte: 'paid_up_capital_min', lte: 'paid_up_capital_max' },
  annual_turnover: { kind: 'number', gte: 'annual_turnover_min', lte: 'annual_turnover_max' },
  employees: { kind: 'number', gte: 'employees_min', lte: 'employees_max' },
  registration: { kind: 'choice', options: ['registered', 'licensed', 'licensed_or_registered', 'none'] },
  online_presence: { kind: 'choice', options: ONLINE_PRESENCE },
  selling_platform: { kind: 'choice', options: SELLING_PLATFORMS },
  chamber: { kind: 'choice', options: CHAMBERS.filter((c) => c !== 'none') },
  halal: { kind: 'choice', options: HALAL },
  target_market: { kind: 'choice', options: MARKETS },
  interest: { kind: 'choice', options: INTERESTS },
  community: { kind: 'choice', options: ['indian', 'bumiputera', 'other'] },
  citizenship: { kind: 'choice', options: ['malaysian', 'other'] },
  owner_age: { kind: 'number', gte: 'age_min', lte: 'age_max' },
  note: { kind: 'note' },
} as const satisfies Record<string, FieldKind>;
export type FieldKey = keyof typeof FIELDS;

/** The editor field a stored rule belongs to ("years_operating_min" is the field "years_operating"). */
export function fieldKey(ruleField: string): FieldKey {
  if (ruleField in FIELDS) return ruleField as FieldKey;
  const hit = (Object.entries(FIELDS) as [FieldKey, FieldKind][]).find(([, f]) => f.kind === 'number' && (f.gte === ruleField || f.lte === ruleField));
  return hit?.[0] ?? 'note';
}

/**
 * Until migration 20260701000295 both bounds of these two fields were stored under one key. Old rules (news conditions saved
 * before the fix, and programme versions, which are append-only) still use it, so they are read as the key for their bound.
 */
const LEGACY_KEYS: Record<string, Partial<Record<MatchRule['op'], string>>> = {
  paid_up_capital_min: { lte: 'paid_up_capital_max' },
  annual_turnover_max: { gte: 'annual_turnover_min' },
};
export function normaliseRule<R extends { field: string; op: string }>(r: R): R {
  const field = LEGACY_KEYS[r.field]?.[r.op as MatchRule['op']];
  return field ? { ...r, field } : r;
}

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const ruleSchema = z
  .object({
    field: z.string().max(40),
    op: z.enum(['eq', 'in', 'gte', 'lte', 'note']),
    value: z.union([z.string().max(40), z.number().min(0).max(2_000_000_000), z.array(z.string().max(60)).min(1).max(40)]).optional(),
    quote: z.string().trim().min(1).max(600),
  })
  .transform(normaliseRule)
  .refine((r) => {
    const f: FieldKind = FIELDS[fieldKey(r.field)];
    if (f.kind === 'note') return r.field === 'note' && r.op === 'note';
    if (f.kind === 'number') return (r.op === 'gte' ? r.field === f.gte : r.op === 'lte' && r.field === f.lte) && typeof r.value === 'number';
    if (f.kind === 'date') return (r.op === 'gte' || r.op === 'lte') && typeof r.value === 'string' && isoDate.test(r.value);
    return r.op === 'in' && Array.isArray(r.value) && r.value.every((v) => (f.options as readonly string[]).includes(v));
  });

export const conditionSetSchema = z.object({
  match: z.enum(['all', 'any']),
  groups: z.array(z.object({ match: z.enum(['all', 'any']), rules: z.array(ruleSchema).min(1).max(MAX_RULES) })).max(MAX_GROUPS),
});

/** The editor's hidden field: "" means no conditions; anything malformed is refused (`undefined`). */
export function parseConditions(raw: string): ConditionSet | null | undefined {
  if (!raw.trim()) return null;
  try {
    const p = conditionSetSchema.safeParse(JSON.parse(raw));
    return p.success ? (p.data.groups.length ? (p.data as ConditionSet) : null) : undefined;
  } catch {
    return undefined;
  }
}

/** `agency`: only the provider can judge it; INOK shows the wording and does not decide. */
export function combine(match: Combine, statuses: RuleStatus[]): RuleStatus {
  const has = (s: RuleStatus) => statuses.includes(s);
  if (statuses.length === 0) return 'agency';
  if (match === 'all') return has('not_met') ? 'not_met' : has('unknown') ? 'unknown' : has('met') ? 'met' : 'agency';
  return has('met') ? 'met' : has('unknown') ? 'unknown' : has('agency') ? 'agency' : 'not_met';
}

export type Outcome = 'match' | 'incomplete' | 'no_match';

export interface Opportunity {
  sectors?: string[];
  states?: string[];
  conditions?: ConditionSet | null;
}

export interface Assessment {
  outcome: Outcome;
  /** True when the opportunity limits who it is for at all (industry, state or a provider condition). */
  targeted: boolean;
  /** Editor fields the business has not answered and that could change the result. */
  missing: FieldKey[];
  rules: { rule: MatchRule; status: RuleStatus; group: number }[];
}

export function assess(o: Opportunity, p: AssistanceProfile, today = new Date()): Assessment {
  const rules: Assessment['rules'] = [];
  const groups = o.conditions?.groups ?? [];
  const groupStatus = groups.map((g, group) =>
    combine(
      g.match,
      g.rules.map((rule) => {
        const status = evaluateRule(rule, p, today);
        rules.push({ rule, status, group });
        return status;
      }),
    ),
  );
  const gates: RuleStatus[] = [];
  // The editor's industry and state limits are treated with the same care: no answer is not a match.
  if (o.sectors?.length) gates.push(evaluateRule({ field: 'sector', op: 'in', value: o.sectors, quote: '-' }, p, today));
  if (o.states?.length) gates.push(evaluateRule({ field: 'state', op: 'in', value: o.states, quote: '-' }, p, today));
  const conditions = groups.length ? combine(o.conditions!.match, groupStatus) : null;
  const all = combine('all', [...gates, ...(conditions && conditions !== 'agency' ? [conditions] : [])]);
  const outcome: Outcome = all === 'not_met' ? 'no_match' : all === 'unknown' ? 'incomplete' : 'match';

  const missing = new Set<FieldKey>();
  if (outcome === 'incomplete') {
    if (o.sectors?.length && gates[0] === 'unknown') missing.add('sector');
    if (o.states?.length && gates[gates.length - 1] === 'unknown') missing.add('state');
    // Only the groups that are still open can change the answer.
    for (const r of rules) if (r.status === 'unknown' && groupStatus[r.group] === 'unknown') missing.add(fieldKey(r.rule.field));
  }
  return { outcome, targeted: Boolean(o.sectors?.length || o.states?.length || groups.length), missing: [...missing], rules };
}

export interface AudienceBusiness {
  org_id: string;
  users: string[];
  profile: AssistanceProfile;
}

/** How many registered businesses an opportunity reaches. Only counts and member ids; nothing about a business leaves the server. */
export function distribute(o: Opportunity, audience: AudienceBusiness[], today = new Date()) {
  const out = { matched: 0, incomplete: 0, notMatched: 0, users: [] as string[], missing: {} as Partial<Record<FieldKey, number>> };
  const users = new Set<string>();
  for (const b of audience) {
    const a = assess(o, b.profile, today);
    if (a.outcome === 'match') {
      out.matched++;
      for (const u of b.users) users.add(u);
    } else if (a.outcome === 'incomplete') {
      out.incomplete++;
      for (const f of a.missing) out.missing[f] = (out.missing[f] ?? 0) + 1;
    } else out.notMatched++;
  }
  out.users = [...users];
  return out;
}
