type ResearchRule = { rule_id: string; payload: { rule_type?: string; explanation?: string; verification_status?: string } };

const funding = (value: unknown): 'grant' | 'financing' | 'training' | 'other' => {
  const type = String(value ?? '').toLowerCase();
  if (type === 'grant' || type === 'grants') return 'grant';
  if (['business loans', 'microfinancing', 'microloan', 'project finance', 'financing', 'working capital financing'].includes(type)) return 'financing';
  if (type === 'training') return 'training';
  return 'other';
};
const amount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 999999999999 ? String(value) : null;
const date = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;

/** Every term is visibly a research summary that a publisher must check against the agency source. */
export function researchTerms(rules: ResearchRule[]): { label: string; text: string }[] {
  const groups = new Map<string, string[]>();
  for (const rule of rules) {
    if (rule.payload.verification_status !== 'Official source cited' || !rule.payload.explanation?.trim()) continue;
    const type = rule.payload.rule_type ?? 'other';
    groups.set(type, [...(groups.get(type) ?? []), rule.payload.explanation.trim()]);
  }
  return [...groups].map(([type, explanations]) => ({
    label: `Research summary — ${type}; confirm with agency`,
    text: explanations.join(' • '),
  }));
}

/** Conservative proposal data. It only enters the existing two-person approval workflow. */
export function researchProgrammeCandidate(payload: Record<string, unknown>, rules: ResearchRule[], today = new Date()): Record<string, unknown> | null {
  const name = payload.official_name;
  const rawUrl = payload.official_programme_url;
  const status = String(payload.availability_status ?? '');
  if (typeof name !== 'string' || name.trim().length < 3 || name.length > 200 || typeof rawUrl !== 'string' || !rawUrl.startsWith('https://')) return null;
  if (['Unverified', 'Closed', 'Suspended', 'Expired', 'Active but temporarily closed', 'Announced but not operational'].includes(status)) return null;
  const close = date(payload.closes_on);
  if (close && close < today.toISOString().slice(0, 10)) return null;
  const categories = Array.isArray(payload.categories) ? payload.categories.map(String) : [];
  const category = categories.includes('Grants') ? 'grants_funding' : categories.includes('Business training') ? 'training'
    : categories.includes('Digitalisation') ? 'digital' : categories.includes('Business loans') || categories.includes('Microfinancing') ? 'business_financing' : 'other';
  const candidate: Record<string, unknown> = {
    name: name.trim(), description: String(payload.description ?? '').slice(0, 4000), info_url: rawUrl,
    category, funding_type: funding(payload.programme_type),
    application_status: status === 'Upcoming and officially confirmed' ? 'upcoming' : status.startsWith('Active') ? 'open' : 'unknown',
    rules: [], terms: researchTerms(rules),
  };
  const min = amount(payload.minimum_amount);
  const max = amount(payload.maximum_amount);
  if (min !== null) candidate.amount_min = min;
  if (max !== null) candidate.amount_max = max;
  if (min !== null || max !== null) candidate.currency = 'MYR';
  if (date(payload.opens_on)) candidate.opens_on = payload.opens_on;
  if (close) candidate.closes_on = close;
  return candidate;
}
