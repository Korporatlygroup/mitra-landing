import { expect, test } from '@playwright/test';
import { createAdmin } from './support/p5-admin';
import { sql, uniq } from './support/db';

const release = uniq('hub-news');
const id = uniq('news-item');
const title = `Synthetic agency announcement ${id}`;
const source = `https://example.test/${id}`;

test('simultaneous editorial staging creates one draft and retains separate permissions', async () => {
  const admin = await createAdmin('admin_super', 'hub-news');
  await sql(`insert into public.opportunity_releases(id,source_sha256,record_count) values($1,repeat('a',64),1)`, [release]);
  await sql(`insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,disposition,reason,reviewed_by,reviewed_at)
    values($1,'announcement',$2,$3,repeat('b',64),'verified','Official source checked for local test',gen_random_uuid(),now())`,
    [release, id, { title, summary: 'Synthetic policy announcement for businesses.', publisher: 'Synthetic Agency', official_url: source }]);
  try {
    const data = { title, summary: 'Synthetic policy announcement for businesses.', body: 'A source-linked synthetic announcement for editorial review.',
      category: 'news', language: 'en', publisher: 'Synthetic Agency', source_url: source };
    const attempts = await Promise.all([
      admin.client.rpc('stage_opportunity_announcement', { p_release: release, p_id: id, p_data: data }),
      admin.client.rpc('stage_opportunity_announcement', { p_release: release, p_id: id, p_data: data }),
    ]);
    expect(attempts.filter(x => !x.error)).toHaveLength(1);
    expect(attempts.filter(x => x.error?.code === '23505')).toHaveLength(1);
    expect((await sql(`select id from public.news_posts where source_url=$1 and title=$2`, [source, title]))).toHaveLength(1);
  } finally {
    await sql(`delete from public.news_posts where source_url=$1 and title=$2`, [source, title]);
    await sql(`delete from public.opportunity_research where release_id=$1`, [release]);
    await sql(`delete from public.opportunity_releases where id=$1`, [release]);
  }
});
