import type { AdminPost, Post, PostBusiness } from '@/lib/posts';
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
