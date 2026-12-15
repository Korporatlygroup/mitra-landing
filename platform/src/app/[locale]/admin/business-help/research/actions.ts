'use server';
import { revalidatePath } from 'next/cache';
import { requireGovAdmin } from '@/server/gov-admin-context';

export type BatchDecisionResult = { accepted: string[]; exceptions: { id: string; reason: string }[] };

export async function approveResearchRule(form: FormData) {
  const locale = String(form.get('locale') ?? 'en');
  if (!['en', 'ms', 'ta'].includes(locale)) throw new Error('Invalid locale');
  const ctx = await requireGovAdmin(locale, '/admin/business-help/research');
  if (!ctx.canReview) throw new Error('Not permitted');
  const field = String(form.get('field') ?? '');
  const op = String(form.get('op') ?? '');
  const quote = String(form.get('quote') ?? '').trim();
  const reason = String(form.get('reason') ?? '').trim();
  if (quote.length < 8 || quote.length > 600 || reason.length < 8 || reason.length > 1000) throw new Error('Exact official quotation and review reason required');
  let value: unknown;
  try { value = JSON.parse(String(form.get('value') ?? '')); } catch { throw new Error('Rule value must be valid JSON'); }
  const { error } = await ctx.session.supabase.rpc('review_opportunity_rule', {
    p_release: String(form.get('release') ?? ''), p_rule_id: String(form.get('ruleId') ?? ''),
    p_rule: { field, op, value, quote }, p_reason: reason,
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/${locale}/admin/business-help/research`);
}

export async function decideResearchRule(form: FormData) {
  const locale = String(form.get('locale') ?? 'en');
  if (!['en', 'ms', 'ta'].includes(locale)) throw new Error('Invalid locale');
  const ctx = await requireGovAdmin(locale, '/admin/business-help/research');
  if (!ctx.canPublish) throw new Error('Not permitted');
  const reason = String(form.get('reason') ?? '').trim();
  if (reason.length < 8 || reason.length > 1000) throw new Error('Independent official-source review reason required');
  const { error } = await ctx.session.supabase.rpc('decide_opportunity_rule', {
    p_release: String(form.get('release') ?? ''), p_rule_id: String(form.get('ruleId') ?? ''),
    p_approve: form.get('decision') === 'approve', p_reason: reason,
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/${locale}/admin/business-help/research`);
}

/** Calls the existing guarded RPC for each record, preserving individual decisions and audit events. */
export async function reviewResearchBatch(_previous: BatchDecisionResult, form: FormData): Promise<BatchDecisionResult> {
  const result: BatchDecisionResult = { accepted: [], exceptions: [] };
  const locale = String(form.get('locale') ?? 'en');
  if (!['en', 'ms', 'ta'].includes(locale)) throw new Error('Invalid locale');
  const ctx = await requireGovAdmin(locale, '/admin/business-help/research');
  const decision = String(form.get('disposition') ?? '');
  if (!(decision === 'verified' && ctx.canReview || decision === 'published' && ctx.canPublish)) throw new Error('Not permitted');
  const release = String(form.get('release') ?? '');
  const kind = String(form.get('kind') ?? '');
  if (!release || release.length > 120 || !['programme','event','tender','resource','announcement','watchlist'].includes(kind)
    || decision === 'published' && ['programme','watchlist'].includes(kind)) throw new Error('Invalid batch');
  let ids: unknown;
  try { ids = JSON.parse(String(form.get('ids') ?? '')); } catch { throw new Error('Invalid selection'); }
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200 || ids.some(x => typeof x !== 'string' || !x || x.length > 160) || new Set(ids).size !== ids.length)
    throw new Error('Invalid selection');
  const reason = String(form.get('reason') ?? '').trim();
  if (reason.length < 8 || reason.length > 1000) throw new Error('Specific evidence and reason required');
  const until = String(form.get('reviewUntil') ?? '');
  if (decision === 'published' && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('Review date required');
  const expiry = decision === 'published' ? new Date(`${until}T23:59:59+08:00`).toISOString() : null;
  for (const id of ids as string[]) {
    const { error } = await ctx.session.supabase.rpc('review_opportunity_record', {
      p_release: release, p_kind: kind, p_id: id, p_disposition: decision, p_reason: reason,
      p_review_until: expiry,
    });
    if (error) result.exceptions.push({ id, reason: error.message }); else result.accepted.push(id);
  }
  revalidatePath(`/${locale}/admin/business-help/research`);
  revalidatePath(`/${locale}/business-help/opportunities`);
  return result;
}

export async function reviewResearch(form: FormData) {
  const locale = String(form.get('locale') ?? 'en');
  if (!['en', 'ms', 'ta'].includes(locale)) throw new Error('Invalid locale');
  const ctx = await requireGovAdmin(locale, '/admin/business-help/research');
  const disposition = String(form.get('disposition') ?? '');
  if (disposition === 'published' ? !ctx.canPublish : !ctx.canReview) throw new Error('Not permitted');
  const release = String(form.get('release') ?? '');
  const kind = String(form.get('kind') ?? '');
  const id = String(form.get('id') ?? '');
  const reason = String(form.get('reason') ?? '').trim();
  const until = String(form.get('reviewUntil') ?? '');
  if (reason.length < 8 || reason.length > 1000) throw new Error('A specific review reason is required');
  if (disposition === 'published' && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('A review validity date is required');
  const { error } = await ctx.session.supabase.rpc('review_opportunity_record', {
    p_release: release, p_kind: kind, p_id: id, p_disposition: disposition,
    p_reason: reason, p_review_until: disposition === 'published' ? new Date(`${until}T23:59:59+08:00`).toISOString() : null,
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/${locale}/admin/business-help/research`);
  revalidatePath(`/${locale}/business-help/opportunities`);
}

export async function approveResearchAction(form: FormData) {
  const locale = String(form.get('locale') ?? 'en');
  if (!['en', 'ms', 'ta'].includes(locale)) throw new Error('Invalid locale');
  const ctx = await requireGovAdmin(locale, '/admin/business-help/research');
  if (!ctx.canPublish) throw new Error('Not permitted');
  const reason = String(form.get('reason') ?? '').trim();
  const until = String(form.get('reviewUntil') ?? '');
  if (reason.length < 8 || reason.length > 1000 || !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('Fresh evidence and a review date are required');
  const { error } = await ctx.session.supabase.rpc('review_opportunity_action', {
    p_release: String(form.get('release') ?? ''), p_action: String(form.get('action') ?? ''),
    p_reason: reason, p_review_until: new Date(`${until}T23:59:59+08:00`).toISOString(),
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/${locale}/admin/business-help/research`);
  revalidatePath(`/${locale}/business-help/opportunities`);
}
