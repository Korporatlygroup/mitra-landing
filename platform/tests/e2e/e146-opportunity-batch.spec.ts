import { expect, test } from '@playwright/test';
import { actorGoto, createAdmin, type Admin } from './support/p5-admin';
import { sql, uniq } from './support/db';

const release = uniq('hub-batch');
const recordId = uniq('hub-programme');
const agencyName = `Synthetic Evidence Agency ${recordId}`;
let admin: Admin;
let sourceId: string;

test.beforeAll(async () => {
  admin = await createAdmin('admin_super', 'hub-batch');
  const { data, error } = await admin.client.rpc('gov_register_source', {
    p_agency_code: `HUB${recordId.replace(/[^a-z0-9]/gi, '').slice(-12).toUpperCase()}`,
    p_agency_name: agencyName, p_domain: 'example.test', p_name: `Synthetic source ${recordId}`,
    p_type: 'manual', p_adapter: 'manual', p_hosts: ['example.test'], p_urls: ['https://example.test/programme'],
    p_method: 'manual_entry', p_restrictions: null,
  });
  expect(error).toBeNull();
  sourceId = String(data);
  await sql(`insert into public.opportunity_releases(id,source_sha256,record_count) values($1,repeat('a',64),1)`, [release]);
  await sql(`insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,disposition,reason,reviewed_by,reviewed_at)
    values($1,'programme',$2,$3,repeat('b',64),'verified','Official programme page and current terms checked',gen_random_uuid(),now())`,
    [release, recordId, { programme_id: recordId, official_name: `Synthetic grant ${recordId}`, agency: agencyName,
      official_programme_url: 'https://example.test/programme', description: 'Test grant for a verified business.',
      availability_status: 'Active and accepting applications', programme_type: 'Grants', categories: ['Grants'], maximum_amount: 5000 }]);
});

test.afterAll(async () => {
  await sql(`delete from public.gov_change_proposals where source_id=$1`, [sourceId]);
  await sql(`delete from public.opportunity_research where release_id=$1`, [release]);
  await sql(`delete from public.opportunity_releases where id=$1`, [release]);
  await sql(`delete from public.gov_sources where id=$1`, [sourceId]);
});

test('verified programme is staged once through the existing Navigator proposal workflow', async ({ page }) => {
  await actorGoto(page, admin, '/en/admin/business-help/research?state=verified&kind=programme');
  await page.getByLabel('Category').selectOption('programme');
  await page.getByLabel('Status').selectOption('verified');
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByRole('button', { name: 'Prepare batch proposals' }).click();
  await expect(page.getByRole('status').filter({ hasText: '1 proposals prepared' })).toBeVisible();
  const proposals = await sql<{ candidate: { name: string; funding_type: string; rules: unknown[] }; status: string }>(
    `select candidate,status from public.gov_change_proposals where source_id=$1`, [sourceId]);
  expect(proposals).toHaveLength(1);
  expect(proposals[0]).toMatchObject({ status: 'pending', candidate: { funding_type: 'grant', rules: [] } });
  await page.getByRole('button', { name: 'Prepare batch proposals' }).click();
  await expect(page.getByRole('status').filter({ hasText: '0 proposals prepared; 1 exceptions' })).toBeVisible();
});
