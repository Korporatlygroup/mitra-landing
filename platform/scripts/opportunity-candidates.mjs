// Turns the researched records (docs/opportunity-research/opportunities.json) into review CANDIDATES in the catalogue's
// own shape. Offline: it reads one file and writes one file. Nothing is published; a person proposes each candidate and a
// different administrator approves it. Only conditions read on an official page become checkable rules; the rest stay notes
// that "only the agency can assess", so nothing is turned into an eligibility claim it was not.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FUNDING = { grant: 'grant', subsidy: 'subsidy', government_financing: 'financing', bank_financing: 'financing', training: 'training' };
const SECTOR = [
  [/related services/i, 'other'],
  [/agri|agro|dairy|poultry|horticult|farm/i, 'agriculture'], [/food/i, 'food-beverage'], [/manufactur|packaging|^machinery$/i, 'manufacturing'],
  [/touris|hospitality|event/i, 'events-hospitality'], [/logistic|transport/i, 'transport-logistics'], [/digital|technology|ict/i, 'tech-digital'], [/retail/i, 'retail-shop'],
];
const MARKETS = new Set(['MY', 'IN', 'SG', 'ID', 'TH', 'VN', 'BN', 'CN', 'JP', 'KR', 'AE', 'SA', 'LK', 'GB', 'AU', 'US']);
// Conditions about who may apply. Anything else (amounts, tenure, margins) is a term, not an eligibility rule.
const ELIGIBILITY = new Set(['ownership', 'applicant_age', 'sector', 'operating_years', 'operating_months', 'paid_up_capital', 'annual_turnover', 'business_size', 'registration', 'group', 'existing_financing']);

// Only government agencies and government-backed banks may be listed. Every record must say which it is ("provider_type");
// anything else (a private organiser, a commercial bank, or "owner_decision_needed") is refused and never becomes a candidate.
// The database applies the same rule when a research record is published (migration 20260701000333).
export const ALLOWED_PROVIDER_TYPES = Object.freeze(['government', 'government_backed_bank']);
export function providerAllowed(r) {
  return ALLOWED_PROVIDER_TYPES.includes(r?.provider_type);
}
/** Splits records into those that may become candidates and those refused, with the reason for each refusal. */
export function partitionByProvider(records) {
  const allowed = [];
  const refused = [];
  for (const r of records) {
    if (providerAllowed(r)) allowed.push(r);
    else refused.push({ title: r?.title, provider: r?.provider, provider_type: r?.provider_type ?? null });
  }
  return { allowed, refused };
}

const clip = (s, n) => (typeof s === 'string' && s.length > n ? s.slice(0, n - 1) + '…' : s);

export function rulesFor(conditions = []) {
  const rules = [];
  for (const c of conditions) {
    if (!ELIGIBILITY.has(c.field) || !c.quote) continue;
    const quote = clip(c.quote, 600);
    const add = (field, op, value) => rules.push({ field, op, value, quote });
    const checked = c.verification === 'verified_on_official_page';
    const num = Number(c.value);
    if (checked && c.field === 'applicant_age' && c.operator === 'between' && Array.isArray(c.value)) { add('age_min', 'gte', Number(c.value[0])); add('age_max', 'lte', Number(c.value[1])); }
    else if (checked && c.field === 'operating_years' && Number.isFinite(num) && ['gte', 'lte'].includes(c.operator)) add(c.operator === 'gte' ? 'years_operating_min' : 'years_operating_max', c.operator, num);
    else if (checked && c.field === 'annual_turnover' && c.operator === 'lte' && Number.isFinite(num)) add('annual_turnover_max', 'lte', num);
    else if (checked && c.field === 'paid_up_capital' && c.operator === 'gte' && Number.isFinite(num)) add('paid_up_capital_min', 'gte', num);
    else if (checked && c.field === 'registration' && c.operator === 'required') add('registration', 'in', ['licensed_or_registered']);
    else if (checked && c.field === 'ownership' && /bumiputera/i.test(`${c.value} ${c.quote}`) && !/non[- ]?bumiputera|semua|all races|india|chinese/i.test(`${c.value} ${c.quote}`)) add('community', 'in', ['bumiputera']);
    else if (checked && c.field === 'ownership' && /warganegara|malaysian/i.test(`${c.value} ${c.quote}`) && !/foreign|permanent resident|bumiputera/i.test(`${c.value} ${c.quote}`)) add('citizenship', 'eq', 'malaysian');
    else rules.push({ field: 'note', op: 'note', quote });
  }
  return rules.slice(0, 40);
}

// A narrow field or a restricted group is read from the record's own title (and its "group" condition), for an editor to confirm.
export function focusOf(r) {
  const f = [/digital|automation/i.test(r.title) && 'digitalisation', /export|market development/i.test(r.title) && 'export', /\bgreen\b|sustainab/i.test(r.title) && 'green'].filter(Boolean);
  return f.length ? f : undefined;
}
export function restrictedTo(r) {
  const text = `${r.title} ${(r.conditions ?? []).filter((c) => c.field === 'group').map((c) => `${c.value} ${c.quote}`).join(' ')}`;
  const g = [/\bwomen\b|wanita/i.test(text) && 'women', /\byouth\b|belia/i.test(text) && 'youth', /\bOKU\b|disabilit/i.test(text) && 'persons_with_disabilities'].filter(Boolean);
  return g.length ? g : undefined;
}

export function toCandidate(r) {
  if (!providerAllowed(r)) throw new Error(`refused: provider type ${JSON.stringify(r?.provider_type ?? null)} is not allowed (${r?.title})`);
  const sectors = [...new Set((r.industries ?? []).map((i) => SECTOR.find(([re]) => re.test(i))?.[1] ?? 'other'))];
  const money = r.currency === 'MYR';
  const c = {
    name: clip(r.title, 200), info_url: r.source_url, application_url: r.application_url?.startsWith('https://') ? r.application_url : undefined,
    description: r.description, funding_type: r.repayment_required === false && /grant|geran/i.test(r.title) ? 'grant' : (FUNDING[r.opportunity_type] ?? 'other'), opportunity_type: r.opportunity_type,
    application_status: ['open', 'closed', 'upcoming'].includes(r.application_status) ? r.application_status : 'unknown',
    opens_on: r.opens_on ?? undefined, closes_on: r.closes_on ?? undefined,
    amount_min: money && r.amount_min != null ? String(r.amount_min) : undefined, amount_max: money && r.amount_max != null ? String(r.amount_max) : undefined,
    currency: money && (r.amount_min != null || r.amount_max != null) ? 'MYR' : undefined,
    funding_purposes: r.funding_purposes?.length ? r.funding_purposes : undefined,
    // "Other" keeps a programme limited to unlisted industries from being shown as open to every industry.
    sectors: sectors.some((s) => s !== 'other') ? sectors.filter((s) => s !== 'other') : sectors.length ? sectors : undefined,
    states: r.eligible_states?.length ? r.eligible_states : undefined,
    target_markets: (r.target_markets ?? []).filter((m) => MARKETS.has(m)),
    provider_country: r.provider_country ?? undefined, event_location: clip(r.event_location, 300) ?? undefined,
    repayment_required: typeof r.repayment_required === 'boolean' ? r.repayment_required : undefined,
    financing_rate: clip(r.financing_rate, 300) ?? undefined, fees: clip(typeof r.fees === 'string' ? r.fees : undefined, 300),
    published_on: r.published_on ?? undefined, rules: rulesFor(r.conditions),
    focus: focusOf(r), restricted_to: restrictedTo(r), is_guarantee: /guarantee/i.test(r.title) || undefined,
  };
  if (!c.target_markets.length) delete c.target_markets;
  return Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined && v !== null));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = new URL('../docs/opportunity-research/', import.meta.url);
  const records = JSON.parse(readFileSync(new URL('opportunities.json', dir), 'utf8'));
  const { allowed, refused } = partitionByProvider(records);
  const out = allowed.map((r) => ({ provider: r.provider, provider_type: r.provider_type, domain: r.provider_domain, checked_on: r.checked_on, candidate: toCandidate(r) }));
  writeFileSync(new URL('candidates.json', dir), JSON.stringify(out, null, 1) + '\n');
  console.log(`${out.length} candidates written (nothing published). ${refused.length} refused:`);
  for (const x of refused) console.log(`  refused (${x.provider_type ?? 'no provider type'}): ${x.title} [${x.provider}]`);
}
