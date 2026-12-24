'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { failure, success, type FormState } from '@/lib/form-state';
import type { Post } from '@/lib/posts';
import { localeSchema, uuidSchema } from '@/lib/schemas';
import { actionUser } from '@/server/action-user';
import { listOrgPosts, savePost, setPostStatus } from '@/server/services/posts';

const saveSchema = z.object({
  orgId: uuidSchema,
  postId: uuidSchema.nullable(),
  version: z.number().int().min(0),
  body: z.string().max(20000),
  link: z.string().max(600),
  captions: z.record(uuidSchema, z.string().max(200)),
});

/** Saves the words and link of a post (a new one becomes a draft). The database checks who may, and the limits. */
export async function savePostAction(input: z.input<typeof saveSchema>): Promise<{ ok: true; id: string; version: number } | { ok: false; errorKey: string }> {
  const p = saveSchema.safeParse(input);
  if (!p.success) return { ok: false, errorKey: 'invalid_data' };
  const { supabase, user } = await actionUser();
  if (!user) return { ok: false, errorKey: 'unauthenticated' };
  const d = p.data;
  const r = await savePost(supabase, d.orgId, d.postId, { body: d.body, link_url: d.link.trim() || null, captions: d.captions }, d.version);
  return r.ok ? { ok: true, id: r.data.id, version: r.data.version } : { ok: false, errorKey: r.errorKey };
}

/** One post as its owner sees it (used by the composer's preview). */
export async function loadPostAction(orgId: string, postId: string): Promise<Post | null> {
  if (!uuidSchema.safeParse(orgId).success || !uuidSchema.safeParse(postId).success) return null;
  const { supabase, user } = await actionUser();
  if (!user) return null;
  const r = await listOrgPosts(supabase, orgId);
  return r.ok ? (r.data.posts.find((x) => x.id === postId) ?? null) : null;
}

const statusSchema = z.object({
  locale: localeSchema,
  orgId: uuidSchema,
  postId: uuidSchema,
  action: z.enum(['publish', 'unpublish', 'remove', 'pin', 'unpin']),
});

export async function postStatusAction(_prev: FormState, f: FormData): Promise<FormState> {
  const p = statusSchema.safeParse(Object.fromEntries(f));
  if (!p.success) return failure('invalid_input');
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  const d = p.data;
  const r = await setPostStatus(supabase, d.orgId, d.postId, d.action);
  if (!r.ok) return failure(r.errorKey);
  revalidatePath(`/${d.locale}/orgs/${d.orgId}/business/posts`);
  return success(`posts.done.${d.action}`);
}
