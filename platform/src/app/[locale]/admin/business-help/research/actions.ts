'use server';
import { revalidatePath } from 'next/cache';
import { requireGovAdmin } from '@/server/gov-admin-context';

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
