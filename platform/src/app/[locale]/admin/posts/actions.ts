'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { parseForm } from '@/lib/form';
import { failure, success, type FormState } from '@/lib/form-state';
import { uuidSchema } from '@/lib/schemas';
import { actionUser } from '@/server/action-user';
import { adminModeratePost, adminModeratePostComment } from '@/server/services/posts';

const moderatePostSchema = z.object({
  postId: uuidSchema,
  action: z.enum(['hide', 'restore', 'dismiss'], 'invalid_input'),
  reason: z.string().trim().max(1000, 'invalid_input').optional(),
});

export async function moderatePostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = parseForm(moderatePostSchema, formData);
  if (!p.ok) return failure(p.errorKey, p.values);
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  const d = p.data;
  const reason = d.reason || null;
  if (d.action === 'hide' && (reason?.length ?? 0) < 5) return failure('reason_required', { reason: reason ?? '' });
  const r = await adminModeratePost(supabase, d.postId, d.action, reason);
  if (!r.ok) return failure(r.errorKey, { reason: reason ?? '' });
  revalidatePath('/', 'layout');
  return success(d.action === 'hide' ? 'postsView.doneHidden' : d.action === 'restore' ? 'postsView.doneRestored' : 'postsView.doneDismissed');
}

const moderateCommentSchema = moderatePostSchema.omit({ postId: true }).extend({ commentId: uuidSchema });

export async function moderateCommentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = parseForm(moderateCommentSchema, formData);
  if (!p.ok) return failure(p.errorKey, p.values);
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  const d = p.data;
  const reason = d.reason || null;
  if (d.action === 'hide' && (reason?.length ?? 0) < 5) return failure('reason_required', { reason: reason ?? '' });
  const r = await adminModeratePostComment(supabase, d.commentId, d.action, reason);
  if (!r.ok) return failure(r.errorKey, { reason: reason ?? '' });
  revalidatePath('/', 'layout');
  return success(d.action === 'hide' ? 'social.doneHidden' : d.action === 'restore' ? 'social.doneRestored' : 'postsView.doneDismissed');
}
