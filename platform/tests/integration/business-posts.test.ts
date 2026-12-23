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
