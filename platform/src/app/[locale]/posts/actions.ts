'use server';

import { z } from 'zod';
import { parseForm } from '@/lib/form';
import { failure, success, type FormState } from '@/lib/form-state';
import type { Post } from '@/lib/posts';
import { REPORT_REASONS, uuidSchema } from '@/lib/schemas';
import { createClient } from '@/lib/supabase/server';
import { actionUser } from '@/server/action-user';
import { getPublicPosts, reportPost } from '@/server/services/posts';

const reportPostSchema = z.object({
  postId: uuidSchema,
  reason: z.enum(REPORT_REASONS, 'invalid_input'),
  note: z.string().trim().max(500, 'invalid_input').optional(),
});

export async function reportPostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = parseForm(reportPostSchema, formData);
  if (!p.ok) return failure(p.errorKey, p.values);
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  const r = await reportPost(supabase, p.data.postId, p.data.reason, p.data.note || null);
  if (!r.ok) return failure(r.errorKey, { reason: p.data.reason, note: p.data.note ?? '' });
  return success('postsView.reportSent');
}

/** The next page of a business's published posts. Null when it could not be read. */
export async function loadPostsAction(slug: string, offset: number): Promise<Post[] | null> {
  if (!/^[a-z0-9-]{3,80}$/.test(slug) || !Number.isInteger(offset) || offset < 0) return null;
  const r = await getPublicPosts(await createClient(), slug, 10, offset);
  return r.ok ? r.data.posts : null;
}
