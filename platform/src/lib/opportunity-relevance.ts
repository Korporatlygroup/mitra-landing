import type { AssistanceProfile } from './gov-matching';

/** Discovery relevance only. Never interprets an agency's eligibility requirements. */
export function opportunityRelevance(item: { kind: string; country: string | null; sectors: string[]; title: string }, profile: AssistanceProfile): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;
  const sectors = [profile.sector, ...(profile.industries ?? [])].filter((s): s is string => Boolean(s));
  if (item.sectors.some(s => sectors.includes(s))) { score += 5; reasons.push('industry'); }
  if (item.country && profile.target_markets?.includes(item.country)) { score += 3; reasons.push('market'); }
  const interests = new Set(profile.interests ?? []);
  if (item.kind === 'event' && (interests.has('events') || interests.has('export'))) { score += 3; reasons.push('interest'); }
  return { score, reasons };
}
