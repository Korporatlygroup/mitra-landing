'use server';

import { revalidatePath } from 'next/cache';
import { requireGovAdmin } from '@/server/gov-admin-context';

export type ActionBatchResult = { approved: string[]; exceptions: { id: string; reason: string }[] };

export async function approveActionBatch(_previous: ActionBatchResult, form: FormData): Promise<ActionBatchResult> {
  const result: ActionBatchResult = { approved: [], exceptions: [] };
  const locale = String(form.get('locale') ?? 'en');
  if (!['en', 'ms', 'ta'].includes(locale)) throw new Error('Invalid locale');
  const ctx = await requireGovAdmin(locale, '/admin/business-help/research');
  if (!ctx.canPublish) throw new Error('Not permitted');
  let items: unknown;
  try { items = JSON.parse(String(form.get('items') ?? '')); } catch { throw new Error('Invalid selection'); }
  if (!Array.isArray(items) || !items.length || items.length > 200 || items.some(x => !x || typeof x.release !== 'string' || typeof x.id !== 'string' || x.release.length > 120 || x.id.length > 160)
      || new Set(items.map(x => `${x.release}:${x.id}`)).size !== items.length) throw new Error('Select up to 200 action links');
  const reason = String(form.get('reason') ?? '').trim();
  const until = String(form.get('reviewUntil') ?? '');
  if (reason.length < 8 || reason.length > 1000 || !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('Fresh evidence and review date required');
  const expiry = new Date(`${until}T23:59:59+08:00`).toISOString();
  for (const item of items as { release: string; id: string }[]) {
    const { error } = await ctx.session.supabase.rpc('review_opportunity_action', {
      p_release: item.release, p_action: item.id, p_reason: reason, p_review_until: expiry,
    });
    if (error) result.exceptions.push({ id: item.id, reason: error.message }); else result.approved.push(item.id);
  }
  revalidatePath(`/${locale}/admin/business-help/research`);
  revalidatePath(`/${locale}/business-help/opportunities`);
  return result;
}
