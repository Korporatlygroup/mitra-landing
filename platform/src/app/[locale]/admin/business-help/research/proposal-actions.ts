'use server';

import { revalidatePath } from 'next/cache';
import { requireGovAdmin } from '@/server/gov-admin-context';

export type ProposalBatchResult = { approved: string[]; exceptions: { id: string; reason: string }[] };

export async function decideProgrammeProposals(_previous: ProposalBatchResult, form: FormData): Promise<ProposalBatchResult> {
  const result: ProposalBatchResult = { approved: [], exceptions: [] };
  const locale = String(form.get('locale') ?? 'en');
  if (!['en', 'ms', 'ta'].includes(locale)) throw new Error('Invalid locale');
  const ctx = await requireGovAdmin(locale, '/admin/business-help/research');
  if (!ctx.canPublish) throw new Error('Not permitted');
  let ids: unknown;
  try { ids = JSON.parse(String(form.get('ids') ?? '')); } catch { throw new Error('Invalid selection'); }
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 || ids.some(x => typeof x !== 'string' || !/^[a-f0-9-]{36}$/.test(x)) || new Set(ids).size !== ids.length)
    throw new Error('Select up to 200 proposals');
  const reason = String(form.get('reason') ?? '').trim();
  if (reason.length < 8 || reason.length > 1000) throw new Error('A documented publication reason is required');
  const { data, error } = await ctx.session.supabase.from('gov_change_proposals')
    .select('id,external_key,status').in('id', ids).eq('status', 'pending').like('external_key', 'research-%');
  if (error || (data ?? []).length !== ids.length) throw new Error('Selection contains an unavailable proposal');
  for (const id of ids as string[]) {
    const response = await ctx.session.supabase.rpc('gov_decide_proposal', {
      p_proposal: id, p_decision: 'approve', p_reason: reason, p_expected_status: 'pending',
    });
    if (response.error) result.exceptions.push({ id, reason: response.error.message }); else result.approved.push(id);
  }
  revalidatePath(`/${locale}/admin/business-help/research`);
  revalidatePath(`/${locale}/business-help`);
  return result;
}
