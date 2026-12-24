import type { AdminPost, AdminPostComment, FeedFilter, FeedItem, FollowState, Post, PostBusiness, PostComment, PostSocialMap } from '@/lib/posts';
import { failFrom, ok, type Db, type Result } from './result';

/** Business posts. Every call runs as the signed-in person (or anonymously); the database decides what they may see and do. */

export async function listOrgPosts(db: Db, orgId: string): Promise<Result<{ business_public: boolean; posts: Post[] }>> {
  const { data, error } = await db.rpc('list_org_posts', { p_org: orgId });
  return error ? failFrom(error) : ok(data as { business_public: boolean; posts: Post[] });
}

export async function savePost(db: Db, orgId: string, postId: string | null, data: { body: string; link_url: string | null; captions?: Record<string, string> }, expectedVersion: number): Promise<Result<{ id: string; version: number }>> {
  const r = await db.rpc('save_business_post', { p_org: orgId, p_post: postId, p_data: data, p_expected_version: expectedVersion });
  return r.error ? failFrom(r.error) : ok(r.data as { id: string; version: number });
}

export async function setPostStatus(db: Db, orgId: string, postId: string, action: 'publish' | 'unpublish' | 'remove' | 'pin' | 'unpin'): Promise<Result<null>> {
  const { error } = await db.rpc('set_business_post_status', { p_org: orgId, p_post: postId, p_action: action });
  return error ? failFrom(error) : ok(null);
}

export async function getPublicPosts(db: Db, slug: string, limit = 10, offset = 0): Promise<Result<{ business: PostBusiness; total: number; posts: Post[] }>> {
  const { data, error } = await db.rpc('get_public_posts', { p_slug: slug, p_limit: limit, p_offset: offset });
  return error ? failFrom(error) : ok(data as { business: PostBusiness; total: number; posts: Post[] });
}

export async function getPublicPost(db: Db, postId: string): Promise<Result<{ business: PostBusiness; post: Post }>> {
  const { data, error } = await db.rpc('get_public_post', { p_post: postId });
  return error ? failFrom(error) : ok(data as { business: PostBusiness; post: Post });
}

export async function reportPost(db: Db, postId: string, reason: string, note: string | null): Promise<Result<null>> {
  const { error } = await db.rpc('report_business_post', { p_post: postId, p_reason: reason, p_note: note });
  return error ? failFrom(error) : ok(null);
}

export async function adminListPosts(db: Db, filter: 'reported' | 'hidden' | 'recent'): Promise<Result<AdminPost[]>> {
  const { data, error } = await db.rpc('admin_list_posts', { p_filter: filter });
  return error ? failFrom(error) : ok(data as AdminPost[]);
}

export async function adminModeratePost(db: Db, postId: string, action: 'hide' | 'restore' | 'dismiss', reason: string | null): Promise<Result<null>> {
  const { error } = await db.rpc('admin_moderate_post', { p_post: postId, p_action: action, p_reason: reason });
  return error ? failFrom(error) : ok(null);
}

export async function getPostSocial(db: Db, postIds: string[]): Promise<Result<PostSocialMap>> {
  if (postIds.length === 0) return ok({});
  const { data, error } = await db.rpc('get_post_social', { p_posts: postIds });
  return error ? failFrom(error) : ok(data as PostSocialMap);
}

export async function getPostFeed(db: Db, filter: FeedFilter, limit = 10, offset = 0): Promise<Result<FeedItem[]>> {
  const { data, error } = await db.rpc('get_post_feed', { p_filter: filter, p_limit: limit, p_offset: offset });
  return error ? failFrom(error) : ok(data as FeedItem[]);
}

export async function getPostComments(db: Db, postId: string, limit = 20, offset = 0): Promise<Result<{ total: number; comments: PostComment[] }>> {
  const { data, error } = await db.rpc('get_post_comments', { p_post: postId, p_limit: limit, p_offset: offset });
  return error ? failFrom(error) : ok(data as { total: number; comments: PostComment[] });
}

export async function getBusinessFollow(db: Db, slug: string): Promise<Result<FollowState>> {
  const { data, error } = await db.rpc('get_business_follow', { p_slug: slug });
  return error ? failFrom(error) : ok(data as FollowState);
}

const done = (error: Parameters<typeof failFrom>[0] | null): Result<null> => (error ? failFrom(error) : ok(null));

export const setBusinessFollow = async (db: Db, slug: string, on: boolean) => done((await db.rpc('set_business_follow', { p_slug: slug, p_follow: on })).error);
export const setPostLike = async (db: Db, postId: string, on: boolean) => done((await db.rpc('set_post_like', { p_post: postId, p_like: on })).error);
export const setPostSave = async (db: Db, postId: string, on: boolean) => done((await db.rpc('set_post_save', { p_post: postId, p_save: on })).error);
export const addPostComment = async (db: Db, postId: string, parentId: string | null, body: string) =>
  done((await db.rpc('add_post_comment', { p_post: postId, p_parent: parentId, p_body: body })).error);
export const editPostComment = async (db: Db, commentId: string, body: string) => done((await db.rpc('edit_post_comment', { p_comment: commentId, p_body: body })).error);
export const deletePostComment = async (db: Db, commentId: string) => done((await db.rpc('delete_post_comment', { p_comment: commentId })).error);
export const reportPostComment = async (db: Db, commentId: string, reason: string) => done((await db.rpc('report_post_comment', { p_comment: commentId, p_reason: reason })).error);

export async function adminListPostComments(db: Db, filter: 'reported' | 'hidden'): Promise<Result<AdminPostComment[]>> {
  const { data, error } = await db.rpc('admin_list_post_comments', { p_filter: filter });
  return error ? failFrom(error) : ok(data as AdminPostComment[]);
}

export async function adminModeratePostComment(db: Db, commentId: string, action: 'hide' | 'restore' | 'dismiss', reason: string | null): Promise<Result<null>> {
  const { error } = await db.rpc('admin_moderate_post_comment', { p_comment: commentId, p_action: action, p_reason: reason });
  return error ? failFrom(error) : ok(null);
}
