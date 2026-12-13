// Shared helpers for the LOCAL demo data scripts (demo-seed.mjs, demo-clean.mjs). LOCAL ONLY.
// Every demo account uses the reserved domain DEMO_DOMAIN; every demo organisation name ends with DEMO_SUFFIX and every
// description carries DEMO_NOTE. Cleanup finds demo data only through these markers.
import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DEMO_DOMAIN = 'inok-demo.example.test';
export const DEMO_SUFFIX = ' (Demo)';
export const DEMO_NOTE = 'Fictional demo business created for local testing only. Not a real company.';

function loadDotenv(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || m[1] in process.env) continue;
    process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  }
}
loadDotenv(join(root, '.env.local'));

export function die(message, code = 1) {
  console.error(message);
  process.exit(code);
}

export const API_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
export const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
export const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
export const DB_URL = process.env.TEST_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54422/postgres';

/**
 * Refuses anything that is not the local INOK stack. There is deliberately no override. Other Supabase stacks may run on this PC, so
 * after the host check the API and the database must also prove to be the same INOK database (an account read from the database must exist in the API).
 */
export async function assertLocal() {
  if (process.env.NODE_ENV === 'production') die('Refusing to run with NODE_ENV=production. Demo data is LOCAL ONLY.', 3);
  if (!API_URL || !PUBLISHABLE_KEY || !SERVICE_KEY) die('Missing local Supabase URL or keys in platform/.env.local (run scripts/write-local-env.mjs).', 2);
  for (const u of [API_URL, DB_URL]) {
    let url;
    try {
      url = new URL(u);
    } catch {
      die('A Supabase or database URL is not valid.', 2);
    }
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) die(`Refusing to run against non-local host ${url.hostname}. Demo data is LOCAL ONLY.`, 3);
  }
  try {
    const u = (await sql(`select id from auth.users where exists (select 1 from public.organisations where type = 'mitra') order by created_at limit 1`))[0];
    if (!u) throw new Error('no INOK accounts found in the database');
    const api = await serviceClient().auth.admin.getUserById(u.id);
    if (api.error || api.data.user?.id !== u.id) throw new Error('the API does not know the accounts of this database');
    await sql('select 1 from public.business_profile_categories limit 1'); // migration 20260701000247
  } catch (e) {
    die(`Refusing: the API and database are not the same local INOK stack with migration 247 applied (${e.message}).`, 3);
  }
}

const authOpts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
export const serviceClient = () => createClient(API_URL, SERVICE_KEY, authOpts);
export const anonClient = () => createClient(API_URL, PUBLISHABLE_KEY, authOpts);

/** Read-only lookups and the marker-scoped cleanup only. Ordinary user actions go through the RPCs as the signed-in user. */
export async function sql(text, params = []) {
  const c = new pg.Client({ connectionString: DB_URL });
  await c.connect();
  try {
    return (await c.query(text, params)).rows;
  } finally {
    await c.end();
  }
}

export function must(r, what) {
  if (r.error) throw new Error(`${what} failed: ${r.error.message}`);
  return r.data;
}
