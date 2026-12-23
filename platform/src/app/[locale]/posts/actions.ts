'use server';

import { z } from 'zod';
import { parseForm } from '@/lib/form';
import { failure, success, type FormState } from '@/lib/form-state';
import type { FeedFilter, FeedItem, Post, PostComment, PostSocialMap } from '@/lib/posts';
import { REPORT_REASONS, uuidSchema } from '@/lib/schemas';
import { createClient } from '@/lib/supabase/server';
import { actionUser } from '@/server/action-user';
import {
  addPostComment, deletePostComment, editPostComment, getPostComments, getPostFeed, getPostSocial, getPublicPosts, reportPost, reportPostComment,
  setBusinessFollow, setPostLike, setPostSave,
} from '@/server/services/posts';
import type { Db, Result } from '@/server/services/result';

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

/** What an interaction answers: 'unauthenticated' sends the visitor to sign in; any other key is shown as an error. */
export type SocialResult = { ok: true } | { ok: false; errorKey: string };

async function act(run: (db: Db) => Promise<Result<null>>): Promise<SocialResult> {
  const { supabase, user } = await actionUser();
  if (!user) return { ok: false, errorKey: 'unauthenticated' };
  const r = await run(supabase);
  return r.ok ? { ok: true } : { ok: false, errorKey: r.errorKey };
}

const id = (v: string) => uuidSchema.safeParse(v).success;
const bad: SocialResult = { ok: false, errorKey: 'invalid_input' };

export async function likePostAction(postId: string, on: boolean): Promise<SocialResult> {
  return id(postId) ? act((db) => setPostLike(db, postId, on === true)) : bad;
}
export async function savePostAction(postId: string, on: boolean): Promise<SocialResult> {
  return id(postId) ? act((db) => setPostSave(db, postId, on === true)) : bad;
}
export async function followBusinessAction(slug: string, on: boolean): Promise<SocialResult> {
  return /^[a-z0-9-]{3,80}$/.test(slug) ? act((db) => setBusinessFollow(db, slug, on === true)) : bad;
}
export async function addCommentAction(postId: string, parentId: string | null, body: string): Promise<SocialResult> {
  if (!id(postId) || (parentId !== null && !id(parentId)) || typeof body !== 'string' || body.length > 4000) return bad;
  return act((db) => addPostComment(db, postId, parentId, body));
}
export async function editCommentAction(commentId: string, body: string): Promise<SocialResult> {
  if (!id(commentId) || typeof body !== 'string' || body.length > 4000) return bad;
  return act((db) => editPostComment(db, commentId, body));
}
export async function deleteCommentAction(commentId: string): Promise<SocialResult> {
  return id(commentId) ? act((db) => deletePostComment(db, commentId)) : bad;
}
export async function reportCommentAction(commentId: string, reason: string): Promise<SocialResult> {
  if (!id(commentId) || !(REPORT_REASONS as readonly string[]).includes(reason)) return bad;
  return act((db) => reportPostComment(db, commentId, reason));
}
export async function loadCommentsAction(postId: string, offset: number): Promise<{ total: number; comments: PostComment[] } | null> {
  if (!id(postId) || !Number.isInteger(offset) || offset < 0) return null;
  const r = await getPostComments(await createClient(), postId, 20, offset);
  return r.ok ? r.data : null;
}
export async function loadSocialAction(postIds: string[]): Promise<PostSocialMap> {
  if (!Array.isArray(postIds) || postIds.length > 60 || !postIds.every(id)) return {};
  const r = await getPostSocial(await createClient(), postIds);
  return r.ok ? r.data : {};
}
/** One page of the Home feed with the counts for those posts. Null when it could not be read. */
export async function loadFeedAction(filter: FeedFilter, offset: number): Promise<{ items: FeedItem[]; social: PostSocialMap } | null> {
  if (!['latest', 'following', 'saved'].includes(filter) || !Number.isInteger(offset) || offset < 0) return null;
  const db = await createClient();
  const r = await getPostFeed(db, filter, 10, offset);
  if (!r.ok) return null;
  const social = await getPostSocial(db, r.data.map((i) => i.post.id));
  return { items: r.data, social: social.ok ? social.data : {} };
}
