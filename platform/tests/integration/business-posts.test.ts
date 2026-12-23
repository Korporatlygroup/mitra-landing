import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMember, anonClient, cleanupUsers, createBusinessOrg, createConfirmedUser, resetBootstrapAfterTest, serviceClient, signIn, sql, uniq, type Signed } from './helpers';

// Migration 410: business posts. Who may write, and what a visitor may see.

let owner: Signed;
let viewer: Signed;
let stranger: Signed;
let org: string;
let slug: string;
let postId: string;
let fileId: string;

const save = (who: Signed, id: string | null, data: Record<string, unknown>, version = 0) =>
  who.client.rpc('save_business_post', { p_org: org, p_post: id, p_data: data, p_expected_version: version });
const act = (who: Signed, action: string, id = postId) => who.client.rpc('set_business_post_status', { p_org: org, p_post: id, p_action: action });
const publicPosts = async () => (await anonClient().rpc('get_public_posts', { p_slug: slug })).data?.posts ?? [];

beforeAll(async () => {
  owner = await signIn(await createConfirmedUser('bp-own'));
  viewer = await signIn(await createConfirmedUser('bp-view'));
  stranger = await signIn(await createConfirmedUser('bp-str'));
  org = await createBusinessOrg(owner, `Kedai Post ${uniq('a')}`);
  await addMember(org, viewer.user.id, 'viewer');
  slug = uniq('kedai-post');
  await sql(`insert into public.business_listings (org_id) values ($1) on conflict do nothing`, [org]);
});
afterAll(async () => {
  await cleanupUsers();
  await resetBootstrapAfterTest();
});

describe('business posts', () => {
  it('only an editor of the business can write; text alone is enough', async () => {
    expect((await save(stranger, null, { body: 'Not mine' })).error?.message).toContain('forbidden');
    expect((await save(viewer, null, { body: 'Read only' })).error?.message).toContain('forbidden');
    const r = await save(owner, null, { body: 'Fresh kuih today #kuih', link_url: 'example.com.my/menu' });
    expect(r.error).toBeNull();
    postId = r.data.id;
    expect((await save(owner, postId, { body: 'x', link_url: 'javascript:alert(1)' }, 1)).error?.message).toContain('invalid_url');
    expect((await act(stranger, 'publish')).error?.message).toContain('forbidden');
    const empty = await save(owner, null, { body: '' });
    expect((await act(owner, 'publish', empty.data.id)).error?.message).toContain('post_empty');
  });

  it('nothing is public until the business page is public', async () => {
    expect((await act(owner, 'publish')).error).toBeNull();
    expect((await anonClient().rpc('get_public_post', { p_post: postId })).error).not.toBeNull();
    await sql(`update public.business_listings set slug = $2, live_name = 'Kedai Post', live_status = 'published' where org_id = $1`, [org, slug]);
    expect((await publicPosts()).map((p: { id: string }) => p.id)).toEqual([postId]);
    expect((await anonClient().from('business_posts').select('id')).error).not.toBeNull();
  });

  it('a file follows its post: public once published, hidden from visitors otherwise', async () => {
    const reg = await serviceClient().rpc('service_register_post_media', {
      p_org: org, p_user: owner.user.id, p_post: postId, p_kind: 'document', p_mime: 'application/pdf', p_size: 100,
      p_sha256: 'a'.repeat(64), p_storage_path: `posts/${org}/${uniq('file')}.pdf`, p_file_name: 'menu.pdf',
    });
    expect(reg.error).toBeNull();
    fileId = reg.data.id;
    // A document waits for the virus scan before visitors see it.
    expect((await publicPosts())[0].media).toEqual([]);
    expect((await anonClient().rpc('get_post_media_access', { p_media: fileId })).error).not.toBeNull();
    expect((await serviceClient().rpc('service_finish_post_scan', { p_id: fileId, p_result: 'clean', p_engine: 'test' })).error).toBeNull();
    expect((await publicPosts())[0].media.map((m: { id: string }) => m.id)).toEqual([fileId]);
    expect((await anonClient().rpc('get_post_media_access', { p_media: fileId })).error).toBeNull();
  });

  it('pin, unpublish and remove are for the business only; a removed file is queued for deletion', async () => {
    expect((await act(viewer, 'pin')).error?.message).toContain('forbidden');
    expect((await act(owner, 'pin')).error).toBeNull();
    expect((await publicPosts())[0].pinned).toBe(true);
    expect((await act(owner, 'unpublish')).error).toBeNull();
    expect(await publicPosts()).toEqual([]);
    expect((await anonClient().rpc('get_post_media_access', { p_media: fileId })).error).not.toBeNull();
    expect((await act(owner, 'publish')).error).toBeNull();
  });

  it('visitors can report; only a reviewer can hide, and members cannot report their own post', async () => {
    expect((await owner.client.rpc('report_business_post', { p_post: postId, p_reason: 'spam' })).error?.message).toContain('forbidden');
    expect((await stranger.client.rpc('report_business_post', { p_post: postId, p_reason: 'spam', p_note: 'advert' })).error).toBeNull();
    expect((await stranger.client.rpc('admin_list_posts', { p_filter: 'reported' })).error?.message).toContain('forbidden');
    expect((await owner.client.rpc('admin_moderate_post', { p_post: postId, p_action: 'restore' })).error?.message).toContain('forbidden');
    await sql(`update public.business_posts set hidden = true where id = $1`, [postId]);
    expect(await publicPosts()).toEqual([]);
    const mine = await owner.client.rpc('list_org_posts', { p_org: org });
    expect(mine.data.posts.find((p: { id: string }) => p.id === postId).hidden).toBe(true);
    await sql(`update public.business_posts set hidden = false where id = $1`, [postId]);
    expect((await act(owner, 'remove')).error).toBeNull();
    expect(await publicPosts()).toEqual([]);
    const queued = await sql<{ n: string }>(`select count(*) n from public.business_post_purges where storage_path like $1`, [`posts/${org}/%`]);
    expect(queued[0]!.n).toBe('1');
  });
});

// Migration 420: likes, comments, follows, saves, the feed and notifications.
describe('community feed', () => {
  let other: Signed;
  let post: string;
  const social = async (who: Signed) => (await who.client.rpc('get_post_social', { p_posts: [post] })).data[post];
  const comments = async (who: Signed) => (await who.client.rpc('get_post_comments', { p_post: post })).data.comments;
  const notified = async (user: string, kind: string) =>
    Number((await sql<{ n: string }>(`select count(*) n from public.notifications where user_id = $1 and kind = $2`, [user, kind]))[0]!.n);

  beforeAll(async () => {
    other = await signIn(await createConfirmedUser('bp-other'));
    post = (await save(owner, null, { body: 'Community post' })).data.id;
    expect((await act(owner, 'publish', post)).error).toBeNull();
  });

  it('a like and a follow count once, and visitors cannot do either', async () => {
    for (let i = 0; i < 2; i++) {
      expect((await stranger.client.rpc('set_post_like', { p_post: post, p_like: true })).error).toBeNull();
      expect((await stranger.client.rpc('set_business_follow', { p_slug: slug, p_follow: true })).error).toBeNull();
    }
    expect(await social(stranger)).toMatchObject({ likes: 1, liked: true });
    expect((await stranger.client.rpc('get_business_follow', { p_slug: slug })).data).toMatchObject({ followers: 1, following: true });
    expect((await anonClient().rpc('set_post_like', { p_post: post, p_like: true })).error).not.toBeNull();
    expect((await owner.client.rpc('set_business_follow', { p_slug: slug, p_follow: true })).error?.message).toContain('forbidden');
    const feed = (await stranger.client.rpc('get_post_feed', { p_filter: 'following' })).data;
    expect(feed.map((i: { post: { id: string } }) => i.post.id)).toContain(post);
    expect((await other.client.rpc('get_post_feed', { p_filter: 'following' })).data).toEqual([]);
  });

  it('comments and replies belong to their writer; personal details are never returned', async () => {
    const add = await stranger.client.rpc('add_post_comment', { p_post: post, p_parent: null, p_body: 'Looks good' });
    expect(add.error).toBeNull();
    const id = add.data.id;
    expect((await owner.client.rpc('add_post_comment', { p_post: post, p_parent: id, p_body: 'Thank you' })).error).toBeNull();
    expect((await other.client.rpc('edit_post_comment', { p_comment: id, p_body: 'hijack' })).error?.message).toContain('forbidden');
    expect((await other.client.rpc('delete_post_comment', { p_comment: id })).error?.message).toContain('forbidden');
    expect((await stranger.client.rpc('edit_post_comment', { p_comment: id, p_body: 'Looks very good' })).error).toBeNull();
    const seen = await comments(other);
    expect(seen.map((c: { body: string }) => c.body)).toEqual(['Looks very good', 'Thank you']);
    expect(JSON.stringify(seen)).not.toContain(stranger.user.id);
    expect(JSON.stringify(seen)).not.toContain('@');
    expect(seen[1].author).toMatchObject({ slug });
    expect((await social(other)).comments).toBe(2);
    expect((await stranger.client.rpc('delete_post_comment', { p_comment: id })).error).toBeNull();
    expect((await comments(other))[0]).toMatchObject({ deleted: true, body: '' });
    expect((await anonClient().from('business_post_comments').select('id')).error).not.toBeNull();
  });

  it('the business and the person replied to are told once, not for every repeat', async () => {
    expect(await notified(owner.user.id, 'post.liked')).toBe(1);
    expect(await notified(owner.user.id, 'post.commented')).toBe(1);
    expect(await notified(owner.user.id, 'business.followed')).toBe(1);
    expect(await notified(stranger.user.id, 'post.replied')).toBe(1);
    await other.client.rpc('set_post_like', { p_post: post, p_like: true });
    expect(await notified(owner.user.id, 'post.liked')).toBe(1);
  });

  it('saving is private, and only a reviewer can moderate a comment', async () => {
    expect((await other.client.rpc('set_post_save', { p_post: post, p_save: true })).error).toBeNull();
    expect((await social(other)).saved).toBe(true);
    expect((await social(stranger)).saved).toBe(false);
    const c = (await other.client.rpc('add_post_comment', { p_post: post, p_parent: null, p_body: 'Report me' })).data.id;
    expect((await stranger.client.rpc('report_post_comment', { p_comment: c, p_reason: 'spam' })).error).toBeNull();
    expect((await stranger.client.rpc('admin_list_post_comments', { p_filter: 'reported' })).error?.message).toContain('forbidden');
    expect((await owner.client.rpc('admin_moderate_post_comment', { p_comment: c, p_action: 'hide', p_reason: 'not nice' })).error?.message).toContain('forbidden');
  });
});
