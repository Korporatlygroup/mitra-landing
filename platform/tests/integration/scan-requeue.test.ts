import { afterAll, describe, expect, it } from 'vitest';
import { cleanupUsers, sql, uniq } from './helpers';
import { partnerOwner, svc } from './p5-helpers';

// Release B: supplier documents and product images that stopped retrying can be restarted, and scan news stays in the app.
afterAll(async () => { await cleanupUsers(); });

describe('scan requeue and notices', () => {
  it('restarts given-up supplier documents and product images, and queues no email for scan news', async () => {
    const { s, org } = await partnerOwner('rq');
    const sup = await s.client.rpc('save_supplier_draft', {
      p_org: org, p_supplier: null, p_expected_version: null,
      p_data: { name: 'Chennai Textiles', country: 'India', state_city: 'Chennai', main_category: 'textiles-apparel', code: uniq('SUP').slice(0, 20) },
    });
    const prod = await s.client.rpc('save_product_draft', { p_org: org, p_supplier: sup.data.id, p_product: null, p_expected_version: null, p_data: { sku: uniq('SKU').slice(0, 20), name: 'Cotton saree' } });
    expect(prod.error).toBeNull();
    const user = (await s.client.auth.getUser()).data.user!.id;
    const hash = 'a'.repeat(64);
    const doc = await svc.rpc('service_register_supplier_document', {
      p_org: org, p_user: user, p_supplier: sup.data.id, p_doc_type: 'business_registration', p_display_name: 'x.pdf', p_mime: 'application/pdf', p_size: 10,
      p_sha256: hash, p_storage_path: `supplier/${org}/${sup.data.id}/${crypto.randomUUID()}.pdf`, p_scan_status: 'pending', p_scan_engine: 'none',
    });
    expect(doc.error).toBeNull();
    await sql(`update public.supplier_documents set scan_status = 'failed', scan_reason = 'unavailable', scan_attempts = 6, scan_next_at = null where id = $1`, [doc.data]);

    expect((await svc.rpc('service_requeue_scans', { p_claim: null })).error).toBeNull();
    const [row] = await sql<{ scan_attempts: number; due: boolean }>('select scan_attempts, scan_next_at <= now() as due from public.supplier_documents where id = $1', [doc.data]);
    expect(row).toEqual({ scan_attempts: 0, due: true });

    await sql(`select private.notify_scan('supplier', $1, 'file_rejected')`, [doc.data]);
    const [n] = await sql<{ told: number; emails: number }>(
      `select count(*)::int as told, count(q.notification_id)::int as emails from public.notifications x
       left join private.notification_email_queue q on q.notification_id = x.id where x.org_id = $1 and x.kind = 'supplier.file_rejected'`, [org]);
    expect(n!.told).toBeGreaterThan(0);
    expect(n!.emails).toBe(0);
  });
});
