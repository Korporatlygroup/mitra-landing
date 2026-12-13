// Removes the LOCAL demo data created by scripts/demo-seed.mjs, and nothing else. LOCAL ONLY: refuses any non-local host.
//
// Usage (from platform/): node scripts/demo-clean.mjs            (dry run: prints what would be removed)
//                         node scripts/demo-clean.mjs --confirm  (removes it)
//
// What counts as demo data (both markers must hold for organisations):
// - accounts whose email ends with @inok-demo.example.test;
// - organisations whose name ends with " (Demo)" AND that were created by one of those accounts;
// - rate-limit counters of exactly those email addresses;
// - news drafts written by those accounts; catalogue images stored under those organisations.
// Agreements (orders) and their deal events have no cascading foreign key, so they are deleted first, only for demo
// organisations. Everything else that belongs to a demo organisation or account goes through the schema's own ON DELETE rules.
// The credentials file is left in place; delete it yourself if you no longer need it.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { DB_URL, DEMO_DOMAIN, DEMO_SUFFIX, assertLocal, die, root, serviceClient, sql } from './demo-lib.mjs';

await assertLocal();
const confirm = process.argv.includes('--confirm');
const svc = serviceClient();

const users = await sql(`select id, email from auth.users where email like $1 order by email`, [`%@${DEMO_DOMAIN}`]);
const userIds = users.map((u) => u.id);
// An earlier run that stopped between deleting accounts and organisations leaves its list here, so a re-run can finish the job.
const PENDING = join(process.env.DEMO_OUT_DIR || join(root, '.demo-local'), 'cleanup-pending.json');
const pending = existsSync(PENDING) ? JSON.parse(readFileSync(PENDING, 'utf8')) : [];
const orgs = userIds.length || pending.length
  ? await sql(`select id, name, type from public.organisations where name like $1 and (created_by = any($2::uuid[]) or (created_by is null and id = any($3::uuid[]))) order by name`, [`%${DEMO_SUFFIX}`, userIds, pending])
  : [];
const orgIds = orgs.map((o) => o.id);
const news = userIds.length ? await sql(`select id, title from public.news_posts where author_id = any($1::uuid[])`, [userIds]) : [];
console.log(`[demo-clean] ${users.length} accounts, ${orgs.length} organisations, ${news.length} news drafts${confirm ? '' : ' (dry run; pass --confirm to remove)'}`);
for (const o of orgs) console.log(`  org: ${o.name} [${o.type}]`);
if (!confirm) process.exit(0);
if (orgs.some((o) => o.type === 'mitra')) die('Refusing: a MITRA organisation matched the demo markers.', 3);

// Catalogue images (storage objects) of demo partner organisations.
for (const o of orgs.filter((x) => x.type === 'partner')) {
  const rows = await sql(`select name from storage.objects where bucket_id = 'catalogue-media' and name like $1`, [`products/${o.id}/%`]);
  if (rows.length) {
    const r = await svc.storage.from('catalogue-media').remove(rows.map((x) => x.name));
    if (r.error) die(`storage remove failed: ${r.error.message}`);
  }
}

// Order matters: agreements first (no cascading key), then the accounts, then the organisations. Deleting an account runs the
// erasure trigger (private.redact_deleted_user), which can only redact listing events while their organisation still exists.
async function inTransaction(fn) {
  const c = new pg.Client({ connectionString: DB_URL });
  await c.connect();
  try {
    await c.query('begin');
    await fn(c);
    await c.query('commit');
  } catch (e) {
    await c.query('rollback');
    die(`cleanup failed, this step was rolled back: ${e.message}`);
  } finally {
    await c.end();
  }
}
if (orgIds.length) {
  mkdirSync(dirname(PENDING), { recursive: true });
  writeFileSync(PENDING, JSON.stringify(orgIds));
  await inTransaction(async (c) => {
    await c.query(
      `delete from public.deal_events where order_id in (select id from public.orders where buyer_org_id = any($1::uuid[]) or seller_org_id = any($1::uuid[]))
         or enquiry_id in (select id from public.enquiries where buyer_org_id = any($1::uuid[]) or seller_org_id = any($1::uuid[]))
         or actor_org_id = any($1::uuid[])`, [orgIds]);
    await c.query(`delete from public.orders where buyer_org_id = any($1::uuid[]) or seller_org_id = any($1::uuid[])`, [orgIds]);
  });
}
if (news.length) await inTransaction((c) => c.query(`delete from public.news_posts where id = any($1::uuid[])`, [news.map((n) => n.id)]));
for (const u of users) {
  const r = await svc.auth.admin.deleteUser(u.id);
  if (r.error) die(`deleteUser ${u.email} failed: ${r.error.message}`);
}
if (orgIds.length) await inTransaction((c) => c.query(`delete from public.organisations where id = any($1::uuid[])`, [orgIds]));
// The invitation counters of the demo addresses (key = hash of the address) are rows the seed created; erasure cannot find them by text.
if (users.length) {
  await inTransaction((c) => c.query('delete from public.rate_limit_events where key = any($1::text[])', [users.map((u) => `invite_to:${createHash('sha256').update(u.email).digest('hex')}`)]));
}
rmSync(PENDING, { force: true });
console.log('[demo-clean] done');
