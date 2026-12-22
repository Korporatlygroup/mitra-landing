import type { Db } from './result';
import { listAllGovProgrammes, type GovProgrammeRow } from './gov';
import { fromProgramme, fromReviewed, type Opportunity, type ReviewedRow } from '@/lib/gov-opportunities';

export interface ReviewedAction {
  kind: string;
  external_id: string;
  action_id: string;
  role: string;
  label: string;
  href: string;
}

/**
 * Everything a signed-in person may browse: published programmes plus the reviewed events, tenders, resources and announcements.
 * Both reads go through the same database functions as before (they decide who sees what). `failed` says a source did not load.
 */
export async function listOpportunities(db: Db): Promise<{ items: Opportunity[]; programmes: GovProgrammeRow[]; reviewed: ReviewedRow[]; failed: boolean }> {
  const [programmes, reviewed] = await Promise.all([listAllGovProgrammes(db), db.rpc('list_reviewed_opportunities', { p_kind: null, p_query: null, p_within_days: null })]);
  const p = programmes.ok ? programmes.data : [];
  const r = ((reviewed.error ? [] : reviewed.data) ?? []) as ReviewedRow[];
  const today = new Date();
  return { items: [...p.map((x) => fromProgramme(x, today)), ...r.map((x) => fromReviewed(x, today))], programmes: p, reviewed: r, failed: !programmes.ok || Boolean(reviewed.error) };
}
