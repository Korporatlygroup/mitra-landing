import 'server-only';
import { distribute, type AudienceBusiness, type ConditionSet, type Opportunity } from '@/lib/conditions';
import { withBusinessFacts, type BusinessFacts } from '@/lib/gov-matching';
import type { AssistanceProfile } from '@/lib/gov-matching';

/** The service-role calls are handed in by the caller (an action or a route), which has already checked who is asking. */
export type OpportunityRpc = <T>(name: 'opportunity_audience' | 'opportunity_pending' | 'opportunity_record', args?: Record<string, unknown>) => Promise<T | null>;

/** Who is registered, reduced to what the matcher needs. Never returned to a browser. */
export async function loadAudience(rpc: OpportunityRpc): Promise<(AudienceBusiness & { emailOk: boolean })[]> {
  const rows = await rpc<{ org_id: string; users: string[]; email_ok: boolean; assist: AssistanceProfile | null; business: BusinessFacts | null }[]>('opportunity_audience');
  return (rows ?? []).map((r) => ({ org_id: r.org_id, users: r.users, emailOk: r.email_ok, profile: withBusinessFacts(r.assist ?? {}, r.business) }));
}

/** Counts only, for the editor's matching preview. */
export async function previewOpportunity(rpc: OpportunityRpc, o: Opportunity) {
  const audience = await loadAudience(rpc);
  const d = distribute(o, audience);
  const emailReady = distribute(o, audience.filter((a) => a.emailOk)).matched;
  return { total: audience.length, matched: d.matched, incomplete: d.incomplete, notMatched: d.notMatched, missing: d.missing, emailReady };
}

/**
 * Announces published opportunities (in-app only, no email or message is sent) to the members of matching businesses.
 * Safe to run twice: the database records each article once.
 */
export async function announceOpportunities(rpc: OpportunityRpc): Promise<number> {
  try {
    const pending = await rpc<{ id: string; sectors: string[]; states: string[]; conditions: ConditionSet | null }[]>('opportunity_pending');
    if (!pending?.length) return 0;
    const audience = await loadAudience(rpc);
    let notices = 0;
    for (const p of pending) {
      const d = distribute(p, audience);
      notices += (await rpc<number>('opportunity_record', { p_post: p.id, p_users: d.users, p_matched: d.matched, p_incomplete: d.incomplete, p_not_matched: d.notMatched })) ?? 0;
    }
    return notices;
  } catch (err) {
    console.error('opportunity announcement failed', { name: (err as Error).name });
    return 0;
  }
}
