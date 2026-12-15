'use server';

import { requireGovAdmin } from '@/server/gov-admin-context';
import { getRolePermissions } from '@/server/services/orgs';
import { announcementDraft } from '@/lib/opportunity-announcement';

export type NewsBatchResult = { staged: string[]; exceptions: { id: string; reason: string }[] };

export async function stageAnnouncementBatch(_previous: NewsBatchResult, form: FormData): Promise<NewsBatchResult> {
  const result: NewsBatchResult = { staged: [], exceptions: [] };
  const locale = String(form.get('locale') ?? 'en');
  if (!['en','ms','ta'].includes(locale)) throw new Error('Invalid locale');
  const ctx = await requireGovAdmin(locale, '/admin/business-help/research');
  const staff = ctx.session.memberships.find(m => m.org.type === 'mitra');
  const permissions = staff ? await getRolePermissions(ctx.session.supabase, staff.role) : new Set<string>();
  if (!ctx.canReview || !permissions.has('content:edit')) throw new Error('Not permitted');
  const release = String(form.get('release') ?? '');
  if (!release || release.length > 120) throw new Error('Invalid release');
  let ids: unknown;
  try { ids = JSON.parse(String(form.get('ids') ?? '')); } catch { throw new Error('Invalid selection'); }
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200 || ids.some(x => typeof x !== 'string' || !x || x.length > 160) || new Set(ids).size !== ids.length)
    throw new Error('Invalid selection');
  const db = ctx.session.supabase;
  const [research, existing] = await Promise.all([
    db.from('opportunity_research').select('external_id,disposition,payload').eq('release_id',release).eq('kind','announcement').in('external_id',ids),
    db.from('news_posts').select('source_url,title', { count: 'exact' }).limit(1000),
  ]);
  if (research.error || existing.error || (existing.count ?? 0) > 1000) throw new Error('Unable to reconcile existing articles');
  const records = new Map(((research.data ?? []) as { external_id: string; disposition: string; payload: Record<string, unknown> }[]).map(r => [r.external_id,r]));
  const sources = new Set(((existing.data ?? []) as { source_url: string | null; title: string }[]).filter(r => r.source_url).map(r => `${r.source_url}\u0000${r.title.trim().toLowerCase()}`));
  for (const id of ids as string[]) {
    const record = records.get(id);
    if (!record || record.disposition !== 'verified') { result.exceptions.push({ id, reason: 'Research announcement is not verified' }); continue; }
    const draft = announcementDraft(record.payload);
    if (!draft) { result.exceptions.push({ id, reason: 'Announcement lacks safe article source or editorial fields' }); continue; }
    const source = String(draft.source_url);
    const key = `${source}\u0000${String(draft.title).trim().toLowerCase()}`;
    if (sources.has(key)) { result.exceptions.push({ id, reason: 'An article already uses this title and official source; reconcile it' }); continue; }
    const { error } = await db.rpc('stage_opportunity_announcement', { p_release: release, p_id: id, p_data: draft });
    if (error) { result.exceptions.push({ id, reason: error.message }); continue; }
    result.staged.push(id);
    sources.add(key);
  }
  return result;
}
