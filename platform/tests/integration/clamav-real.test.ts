import { createHash, randomBytes, randomUUID } from 'node:crypto';
import net from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crc32 } from '@/lib/upload';
import { runScanQueue, type ScanJob, type ScanKind, type ScanQueuePort } from '@/server/scan-queue';
import { scanWithClamd, type Scanner } from '@/server/scanner';
import { ingestDocument, type IngestDeps } from '@/server/services/documents';
import {
  DOCS_BUCKET, addMember, cleanupUsers, createBusinessOrg, createConfirmedUser, enrolAndVerifyTotp, ensureMitraOrg,
  resetBootstrapAfterTest, serviceClient, signIn, sql, trackObject,
} from './helpers';

/**
 * Against a REAL ClamAV (deploy/clamav), never a stub. Skipped unless CLAMAV_TEST_PORT is set (CI has no such container):
 *   docker build -t inok-clamav deploy/clamav && docker run -d -p 127.0.0.1:53310:3310 inok-clamav
 *   CLAMAV_TEST_PORT=53310 npx vitest run --project integration tests/integration/clamav-real.test.ts
 * The EICAR test string is only ever built in memory.
 */
const PORT = Number(process.env.CLAMAV_TEST_PORT ?? 0);
const eicar = () => Buffer.from(['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join(''), 'latin1');
const real: Scanner = (bytes) => scanWithClamd(bytes, { host: '127.0.0.1', port: PORT, timeoutMs: 60_000 });

const pdf = () => Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${randomBytes(8).toString('hex')}\ntrailer\n<< >>\n%%EOF\n`);
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])), chunk('IDAT', Buffer.from('789c6360000000020001', 'hex')), chunk('IEND', Buffer.alloc(0))]);
const seg = (marker: number, data: Buffer) => Buffer.concat([Buffer.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff]), data]);
const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')), seg(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), Buffer.from([0x12, 0x34]), Buffer.from([0xff, 0xd9])]);
const tenMiB = () => {
  const head = Buffer.from('%PDF-1.4\n'); const tail = Buffer.from('%%EOF');
  return Buffer.concat([head, Buffer.alloc(10 * 1024 * 1024 - head.length - tail.length, 0x20), tail]);
};
/** A one-page synthetic PDF encrypted with PyMuPDF (RC4 40, password "secret"): clamd cannot look inside it. */
const encryptedPdf = () =>
  Buffer.from('JVBERi0xLjcKJcK1wrYKJSBXcml0dGVuIGJ5IE11UERGIDEuMjguNgoKMSAwIG9iago8PC9UeXBlL0NhdGFsb2cvUGFnZXMgMiAwIFIvSW5mbzw8L1Byb2R1Y2VyPEU0RkM0OTFERDMyM0I4QTQxNThCOTJBRT4+Pj4+CmVuZG9iagoKMiAwIG9iago8PC9UeXBlL1BhZ2VzL0NvdW50IDEvS2lkc1s0IDAgUl0+PgplbmRvYmoKCjMgMCBvYmoKPDwvRm9udDw8L2hlbHYgNSAwIFI+Pj4+CmVuZG9iagoKNCAwIG9iago8PC9UeXBlL1BhZ2UvTWVkaWFCb3hbMCAwIDU5NSA4NDJdL1JvdGF0ZSAwL1Jlc291cmNlcyAzIDAgUi9QYXJlbnQgMiAwIFIvQ29udGVudHNbNiAwIFJdPj4KZW5kb2JqCgo1IDAgb2JqCjw8L1R5cGUvRm9udC9TdWJ0eXBlL1R5cGUxL0Jhc2VGb250L0hlbHZldGljYS9FbmNvZGluZy9XaW5BbnNpRW5jb2Rpbmc+PgplbmRvYmoKCjYgMCBvYmoKPDwvTGVuZ3RoIDkzL0ZpbHRlci9GbGF0ZURlY29kZT4+CnN0cmVhbQqCV4cfmYj5krf/wLEjXJF3x2iRoJx980BK+v+Ow+8H/vWsuS6cx6tDqOJjnEiEUQB9ouLAQhMrozSeIAIlqmRHYYsPIZjs6yi+iaDwMzzfcniIVylwDqw2mtFdRREKZW5kc3RyZWFtCmVuZG9iagoKeHJlZgowIDcKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDQyIDAwMDAwIG4gCjAwMDAwMDAxMzIgMDAwMDAgbiAKMDAwMDAwMDE4NCAwMDAwMCBuIAowMDAwMDAwMjI1IDAwMDAwIG4gCjAwMDAwMDAzMzIgMDAwMDAgbiAKMDAwMDAwMDQyMSAwMDAwMCBuIAoKdHJhaWxlcgo8PC9TaXplIDcvUm9vdCAxIDAgUi9JRFs8M0QyMjE4NUY0MUMzQjRDMkJCNDgzREMyOUVDMkJGQzM+PEEwN0EwMTNENTQ1NERDRkFENjBFOEFGN0I4NjRGMEJEPl0vRW5jcnlwdDw8L0ZpbHRlci9TdGFuZGFyZC9SIDIvViAxL0xlbmd0aCA0MC9QIC00L0VuY3J5cHRNZXRhZGF0YSB0cnVlL088OTJGRTBGNDQ1NEFENEM5NjQ0NjkzRjMzQzA3Q0I1NEY1ODdEQ0UxRTI2ODJGRTlFQ0VBNjEwN0ExRUY2MzBERD4vVTwzRUU2MjkyRTRBRDcyMDQwMjlDNUIzRDMxOEFFNkJFMkY4OEY0OTk0M0Q2MTQzQTU4MUJCRUU5REQxQThDMzNDPj4+Pj4Kc3RhcnR4cmVmCjU4MgolJUVPRgo=', 'base64');

const listen = (handler: (s: net.Socket) => void) =>
  new Promise<net.Server>((resolve) => { const s = net.createServer(handler); s.listen(0, '127.0.0.1', () => resolve(s)); });
const portOf = (s: net.Server) => (s.address() as net.AddressInfo).port;

describe.skipIf(!PORT)('real ClamAV: verdicts', () => {
  it.each([['PDF', pdf], ['PNG', png], ['JPEG', jpeg], ['10 MiB PDF', tenMiB]])('a clean %s is clean', async (_n, make) => {
    expect(await real(make())).toMatchObject({ status: 'clean' });
  }, 90_000);

  it('the EICAR test string is infected', async () => {
    expect(await real(eicar())).toMatchObject({ status: 'infected' });
  });

  it('a password-protected PDF is never clean', async () => {
    expect(await real(encryptedPdf())).toMatchObject({ status: 'unscannable', reason: 'encrypted' });
  });

  it('eight scans at once all get an answer', async () => {
    const results = await Promise.all([pdf, png, jpeg, pdf, png, jpeg, eicar, pdf].map((make) => real(make())));
    expect(results.map((r) => r.status)).toEqual(['clean', 'clean', 'clean', 'clean', 'clean', 'clean', 'infected', 'clean']);
  }, 90_000);

  it('a scanner that is down or silent is unavailable, never clean', async () => {
    const silent = await listen(() => undefined);
    const closed = await listen(() => undefined);
    const closedPort = portOf(closed);
    closed.close();
    expect(await scanWithClamd(pdf(), { host: '127.0.0.1', port: closedPort })).toMatchObject({ status: 'unavailable', reason: 'connection_error' });
    expect(await scanWithClamd(pdf(), { host: '127.0.0.1', port: portOf(silent), timeoutMs: 500 })).toMatchObject({ status: 'unavailable', reason: 'timeout' });
    silent.close();
  });
});

describe.skipIf(!PORT)('real ClamAV: register, upload, send, scan, approve', () => {
  const svc = serviceClient();
  const rpc = async <T>(name: string, args: Record<string, unknown>) => {
    const { data, error } = await svc.rpc(name, args);
    if (error) throw new Error(`${name}: ${error.message}`);
    return data as T;
  };
  /** The same calls server/privileged.ts makes (that module is server-only). */
  const port: ScanQueuePort = {
    claimScans: (limit) => rpc<ScanJob[]>('service_claim_scans', { p_limit: limit }),
    finishScan: async (j, result, engine, sha256) =>
      (await rpc<string>('service_finish_scan', { p_kind: j.kind, p_id: j.id, p_lease: j.lease, p_result: result, p_engine: engine, p_sha256: sha256 })) !== 'stale',
    listScanPurges: (limit) => rpc<{ kind: ScanKind; id: string; storage_path: string }[]>('service_list_scan_purges', { p_limit: limit }),
    completeScanPurge: async (kind, id) => void (await rpc('service_complete_scan_purge', { p_kind: kind, p_id: id })),
    downloadFromBucket: async (bucket, path) => (await svc.storage.from(bucket).download(path)).data,
    deleteFromBucket: async (bucket, path) => !(await svc.storage.from(bucket).remove([path])).error,
  };
  /** Uploads are deferred, as with the container: stored as pending, scanned by the queue. */
  const deps: IngestDeps = {
    scan: async () => ({ status: 'unavailable', engine: 'clamd', reason: 'deferred' }),
    upload: async (path, bytes, mime) => {
      const { error } = await svc.storage.from(DOCS_BUCKET).upload(path, bytes, { contentType: mime });
      if (!error) trackObject(path);
      return !error;
    },
    remove: async (path) => !(await svc.storage.from(DOCS_BUCKET).remove([path])).error,
    register: async (i) => ({
      ok: true,
      id: await rpc<string>('service_register_document', {
        p_org: i.orgId, p_user: i.userId, p_claim_type: i.claimType, p_doc_type: i.docType, p_display_name: i.displayName,
        p_mime: i.mime, p_size: i.size, p_sha256: i.sha256, p_storage_path: i.storagePath, p_scan_status: i.scanStatus, p_scan_engine: i.scanEngine,
      }),
    }),
    recordRejected: async () => undefined,
    newId: () => randomUUID(),
  };
  /** The queue is shared: make this test's rows the oldest due ones. */
  const first = (ids: string[]) => sql(`update public.verification_documents set scan_next_at = '2000-01-01', scan_attempts = 0 where id = any($1)`, [ids]);
  const row = async (id: string) =>
    (await sql<{ scan_status: string; scan_reason: string | null; scan_engine: string; storage_path: string; scan_attempts: number; scan_next_at: Date | null }>(
      'select * from public.verification_documents where id = $1', [id]))[0]!;
  const exists = async (path: string) => !(await svc.storage.from(DOCS_BUCKET).download(path)).error;

  let owner: Awaited<ReturnType<typeof signIn>>;
  let orgId: string;
  beforeAll(async () => {
    owner = await signIn(await createConfirmedUser('clam'));
    orgId = await createBusinessOrg(owner);
  });
  afterAll(async () => {
    await cleanupUsers();
    await resetBootstrapAfterTest();
  });
  const upload = async (bytes: Buffer, name: string, mime: string) => {
    const r = await ingestDocument(deps, { orgId, userId: owner.user.id, claimType: 'business_registration', docType: 'ssm_certificate', fileName: name, declaredMime: mime, bytes });
    expect(r).toMatchObject({ ok: true, scanStatus: 'pending' });
    return (r as { documentId: string }).documentId;
  };

  it('pending documents can be sent, survive an outage, are scanned, and only then approved', async () => {
    const ids = [await upload(pdf(), 'a.pdf', 'application/pdf'), await upload(png(), 'b.png', 'image/png'),
      await upload(jpeg(), 'c.jpg', 'image/jpeg'), await upload(tenMiB(), 'd.pdf', 'application/pdf')];
    const sent = await owner.client.rpc('submit_claim', { p_org: orgId, p_type: 'business_registration', p_document_ids: ids, p_note: null });
    expect(sent.error).toBeNull();
    const claimId = sent.data.claim_id as string;
    const reviewer = await signIn(await createConfirmedUser('clamrev'));
    await addMember(await ensureMitraOrg(reviewer.user.id), reviewer.user.id, 'admin_review');
    await enrolAndVerifyTotp(reviewer.client);
    const approve = () => reviewer.client.rpc('decide_claim', { p_claim: claimId, p_decision: 'approve', p_reason: 'evidence reviewed', p_expected_version: 1 });
    expect((await approve()).error?.message).toBe('evidence_not_clean');
    expect((await reviewer.client.rpc('get_document_access', { p_doc: ids[0] })).error?.message).toBe('document_not_available');

    // outage: nothing becomes clean, the document is scheduled for a retry
    await first(ids);
    await runScanQueue(port, async () => scanWithClamd(pdf(), { host: '127.0.0.1', port: 1 }), { maxItems: 1 });
    const retried = (await Promise.all(ids.map(row))).filter((r) => r.scan_status === 'failed');
    expect(retried).toHaveLength(1);
    expect(retried[0]).toMatchObject({ scan_reason: 'unavailable' });
    expect(retried[0]!.scan_next_at!.getTime()).toBeGreaterThan(Date.now());

    // retry with the real scanner
    await first(ids);
    await runScanQueue(port, real, { maxItems: ids.length });
    for (const id of ids) {
      expect(await row(id)).toMatchObject({ scan_status: 'clean', scan_reason: null });
      expect((await row(id)).scan_engine).toBe('clamd');
    }
    expect((await approve()).error).toBeNull();
    expect((await owner.client.rpc('get_document_access', { p_doc: ids[0] })).error).toBeNull();
  }, 180_000);

  it('infected bytes are rejected and removed; an encrypted PDF has to be replaced; changed bytes are never clean', async () => {
    const bad = await upload(pdf(), 'bad.pdf', 'application/pdf');
    const locked = await upload(encryptedPdf(), 'locked.pdf', 'application/pdf');
    const swapped = await upload(pdf(), 'swapped.pdf', 'application/pdf');
    // EICAR cannot pass upload validation, so put it behind a registered row directly (synthetic storage object).
    const badPath = (await row(bad)).storage_path;
    expect((await svc.storage.from(DOCS_BUCKET).update(badPath, eicar(), { contentType: 'application/pdf' })).error).toBeNull();
    await sql('update public.verification_documents set sha256 = $2 where id = $1', [bad, createHash('sha256').update(eicar()).digest('hex')]);
    expect((await svc.storage.from(DOCS_BUCKET).update((await row(swapped)).storage_path, pdf(), { contentType: 'application/pdf' })).error).toBeNull();

    await first([bad, locked, swapped]);
    await runScanQueue(port, real, { maxItems: 3 });
    expect(await row(bad)).toMatchObject({ scan_status: 'infected' });
    expect(await exists(badPath)).toBe(false);
    expect(await row(locked)).toMatchObject({ scan_status: 'failed', scan_reason: 'encrypted', scan_next_at: null });
    expect(await row(swapped)).toMatchObject({ scan_status: 'failed', scan_reason: 'integrity', scan_next_at: null });
    for (const id of [bad, locked, swapped]) expect((await owner.client.rpc('get_document_access', { p_doc: id })).error).not.toBeNull();
    const told = await sql<{ kind: string }>('select kind from public.notifications where user_id = $1 order by kind', [owner.user.id]);
    expect(told.map((n) => n.kind)).toEqual(expect.arrayContaining(['verification.file_rejected', 'verification.file_replace']));
  }, 120_000);
});
