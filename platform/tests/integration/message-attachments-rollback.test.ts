import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanupUsers, createBusinessOrg, createConfirmedUser, DB_URL, signIn, sql, type Signed } from './helpers';

// The rollback of migration 370 must not lose anything a person sent: a message that was only files stays (with placeholder text), the file metadata is kept,
// the file objects are never touched, and the migration can be applied again. Everything runs in one transaction that is rolled back at the end.
const root = path.resolve(import.meta.dirname, '..', '..', 'supabase');
const UP = fs.readFileSync(path.join(root, 'migrations', '20260701000370_message_attachments.sql'), 'utf8');
const DOWN = fs.readFileSync(path.join(root, 'rollback', '000370_down.sql'), 'utf8').replace(/^\s*(begin|commit);\s*$/gim, '');

let buyer: Signed;
let buyerOrg: string;
let sellerOrg: string;
let enquiry: string;

beforeAll(async () => {
  buyer = await signIn(await createConfirmedUser('rbbuyer'));
  const seller = await signIn(await createConfirmedUser('rbseller'));
  buyerOrg = (await buyer.client.rpc('create_org', { p_type: 'buyer', p_name: `Rollback buyer ${buyer.user.id.slice(0, 8)}` })).data;
  sellerOrg = await createBusinessOrg(seller);
  enquiry = (await sql<{ id: string }>(
    `insert into public.enquiries(buyer_org_id,seller_org_id,origin,topic,opened_by_org_id,created_by) values($1,$2,'listing','Rollback check',$1,$3) returning id`,
    [buyerOrg, sellerOrg, buyer.user.id]))[0]!.id;
});
afterAll(async () => { await cleanupUsers(); });

it('down keeps file-only messages (placeholder text) and file metadata, leaves objects alone; up works again; down twice is safe', async () => {
  const c = new pg.Client({ connectionString: DB_URL });
  await c.connect();
  const q = async <T extends pg.QueryResultRow = Record<string, unknown>>(text: string, params: unknown[] = []) => (await c.query<T>(text, params)).rows;
  try {
    await c.query('begin');
    const path1 = `enq/${enquiry}/${crypto.randomUUID()}.pdf`;
    const path2 = `enq/${enquiry}/${crypto.randomUUID()}.png`;
    const path3 = `enq/${enquiry}/${crypto.randomUUID()}.txt`;
    const textMsg = (await q<{ id: string }>(`insert into public.enquiry_messages(enquiry_id,sender_user_id,sender_org_id,body,client_key) values($1,$2,$3,'Plain hello','k-text-0001') returning id`, [enquiry, buyer.user.id, buyerOrg]))[0]!.id;
    const fileMsg = (await q<{ id: string }>(`insert into public.enquiry_messages(enquiry_id,sender_user_id,sender_org_id,body,client_key) values($1,$2,$3,'','k-file-0001') returning id`, [enquiry, buyer.user.id, buyerOrg]))[0]!.id;
    const ins = (name: string, mime: string, pth: string, msg: string | null, pos: number) => q(
      `insert into public.message_attachments(enquiry_id,message_id,uploader_user_id,uploader_org_id,display_name,mime_type,size_bytes,sha256,storage_path,scan_status,position)
       values($1,$2,$3,$4,$5,$6,1234,$7,$8,'clean',$9)`, [enquiry, msg, buyer.user.id, buyerOrg, name, mime, 'a'.repeat(64), pth, pos]);
    await ins('Price list.pdf', 'application/pdf', path1, fileMsg, 1);
    await ins('Hall photo.png', 'image/png', path2, fileMsg, 0);
    await ins('unsent.txt', 'text/plain', path3, null, 0);

    // Down
    await c.query(DOWN);
    expect((await q(`select to_regclass('public.message_attachments') as t`))[0]!.t).toBeNull();
    const placeholder = (await q<{ body: string }>('select body from public.enquiry_messages where id = $1', [fileMsg]))[0]!;
    expect(placeholder.body).toBe('[Attachment removed by system rollback: Hall photo.png, Price list.pdf]');
    expect((await q<{ body: string }>('select body from public.enquiry_messages where id = $1', [textMsg]))[0]!.body).toBe('Plain hello');
    const kept = await q<{ display_name: string; storage_path: string; message_id: string | null; sha256: string; size_bytes: string }>(
      'select display_name, storage_path, message_id, sha256, size_bytes from public.message_attachments_rolled_back where enquiry_id = $1 order by display_name', [enquiry]);
    expect(kept.map((r) => r.display_name)).toEqual(['Hall photo.png', 'Price list.pdf', 'unsent.txt']);
    expect(kept.map((r) => r.storage_path).sort()).toEqual([path1, path2, path3].sort());
    expect(kept.find((r) => r.display_name === 'unsent.txt')!.message_id).toBeNull();
    expect(Number(kept[0]!.size_bytes)).toBe(1234);
    // The retained table is closed to the app's roles, and the bucket (with its objects) is untouched.
    const grants = await q('select grantee from information_schema.role_table_grants where table_name = $1 and table_schema = $2 and grantee in ($3,$4)', ['message_attachments_rolled_back', 'public', 'anon', 'authenticated']);
    expect(grants).toHaveLength(0);
    expect((await q(`select 1 from storage.buckets where id = 'message-attachments'`))).toHaveLength(1);
    // The older rules are back: an empty message is refused again.
    await c.query('savepoint s1');
    await expect(c.query(`insert into public.enquiry_messages(enquiry_id,sender_user_id,sender_org_id,body,client_key) values($1,$2,$3,'','k-empty-0001')`, [enquiry, buyer.user.id, buyerOrg])).rejects.toMatchObject({ code: '23514' });
    await c.query('rollback to savepoint s1');

    // Up again
    await c.query(UP);
    expect((await q(`select to_regclass('public.message_attachments') as t`))[0]!.t).not.toBeNull();
    expect((await q('select count(*)::int as n from public.message_attachments'))[0]!.n).toBe(0);
    expect((await q(`select to_regprocedure('public.post_enquiry_message_with_attachments(uuid,text,text,uuid[])') as f`))[0]!.f).not.toBeNull();
    expect((await q<{ body: string }>('select body from public.enquiry_messages where id = $1', [fileMsg]))[0]!.body).toContain('Attachment removed by system rollback');
    await q(`insert into public.enquiry_messages(enquiry_id,sender_user_id,sender_org_id,body,client_key) values($1,$2,$3,'','k-empty-0002')`, [enquiry, buyer.user.id, buyerOrg]);

    // Down a second time (with the retained table already there) neither fails nor duplicates rows
    await c.query(DOWN);
    expect((await q<{ n: number }>('select count(*)::int as n from public.message_attachments_rolled_back where enquiry_id = $1', [enquiry]))[0]!.n).toBe(3);
    expect((await q<{ body: string }>(`select body from public.enquiry_messages where client_key = 'k-empty-0002'`))[0]!.body).toBe('[Attachment removed by system rollback]');
  } finally {
    await c.query('rollback').catch(() => undefined);
    await c.end();
  }
  // Nothing from the check is left behind.
  expect((await sql(`select to_regclass('public.message_attachments_rolled_back') as t`))[0]!.t).toBeNull();
  expect((await sql(`select to_regclass('public.message_attachments') as t`))[0]!.t).not.toBeNull();
});
