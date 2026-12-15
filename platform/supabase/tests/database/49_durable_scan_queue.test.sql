-- Everything below runs inside one transaction that is rolled back: no data survives the test file.
-- Synthetic users only (@example.test). Helper schema "tt" lives only for this transaction.
begin;
create extension if not exists pgtap with schema extensions;

create schema tt;
grant usage on schema tt to public;

create table tt.u (name text primary key, id uuid not null default gen_random_uuid(), email text not null);
grant select on tt.u to public;

create function tt.mkuser(p_name text, p_confirmed boolean default true, p_consent boolean default true) returns uuid
language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
  v_email text := p_name || '@example.test';
begin
  insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_id, 'authenticated', 'authenticated', v_email, case when p_confirmed then now() end, '{}'::jsonb,
    case when p_consent then '{"consents":{"terms":"2026-07","privacy":"2026-07"}}'::jsonb else '{}'::jsonb end, now(), now());
  insert into tt.u (name, id, email) values (p_name, v_id, v_email);
  return v_id;
end $$;

create function tt.uid(p_name text) returns uuid language sql stable as $$ select id from tt.u where name = p_name $$;

-- Become an authenticated API user with a given aal (same GUCs PostgREST sets).
create function tt.act(p_name text, p_aal text default 'aal1') returns void
language plpgsql as $$
declare v tt.u;
begin
  reset role;
  select * into v from tt.u where name = p_name;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v.id, 'role', 'authenticated', 'email', v.email, 'aal', p_aal)::text, true);
  set local role authenticated;
end $$;

create function tt.anon() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
end $$;

create function tt.svc() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;

create function tt.pg() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Setup helpers (run as postgres).
create function tt.fresh_mitra() returns void language plpgsql as $$
begin
  perform tt.pg();
  delete from public.organisations where type = 'mitra';
  update private.bootstrap_state set completed_at = null, completed_user_id = null;
end $$;

create function tt.mkorg(p_type public.org_type, p_name text, p_owner text, p_role public.member_role default 'owner')
returns uuid language plpgsql as $$
declare v_org uuid;
begin
  perform tt.pg();
  insert into public.organisations (type, name, created_by) values (p_type, p_name, tt.uid(p_owner)) returning id into v_org;
  insert into public.memberships (org_id, user_id, role) values (v_org, tt.uid(p_owner), p_role);
  return v_org;
end $$;

create function tt.addm(p_org uuid, p_user text, p_role public.member_role) returns void language plpgsql as $$
begin
  perform tt.pg();
  insert into public.memberships (org_id, user_id, role) values (p_org, tt.uid(p_user), p_role);
end $$;

-- Org ids by label, usable from any role inside SQL strings.
create table tt.o (label text primary key, id uuid not null);
grant select on tt.o to public;
create function tt.oid(p_label text) returns uuid language sql stable as $$ select id from tt.o where label = p_label $$;
create function tt.reg(p_label text, p_id uuid) returns uuid language plpgsql as $$
begin
  insert into tt.o (label, id) values (p_label, p_id);
  return p_id;
end $$;

-- ---------- Phase 2 helpers (setup runs as postgres; assertions run as the acting role) ----------
create table tt.ids (label text primary key, id uuid);
grant select, insert, update on tt.ids to public;
create function tt.id(p_label text) returns uuid language sql stable as $$ select id from tt.ids where label = p_label $$;

create function tt.mkdoc(p_label text, p_org uuid, p_user text, p_claim public.claim_type, p_doc public.doc_type,
                         p_status public.scan_status default 'clean') returns uuid language plpgsql as $$
declare v uuid;
begin
  perform tt.pg();
  v := public.service_register_document(p_org, tt.uid(p_user), p_claim, p_doc, 'file-' || p_label || '.pdf', 'application/pdf', 1234,
         encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'), 'tt/' || gen_random_uuid()::text, p_status, 'tt-engine');
  insert into tt.ids (label, id) values (p_label, v);
  return v;
end $$;

create function tt.setst(p_claim uuid, p_status public.claim_status, p_version integer default null) returns void language plpgsql as $$
begin
  perform tt.pg();
  update public.verification_claims set status = p_status, version = coalesce(p_version, version) where id = p_claim;
end $$;

create function tt.std(p_name text, p_ssm text) returns jsonb language sql immutable as $$
  select jsonb_build_object('business_name', p_name, 'category_slug', 'food-beverage', 'registration_status', 'registered',
    'ssm_number', p_ssm, 'business_type', 'sole_proprietorship', 'state', 'Selangor', 'district', 'Petaling',
    'address_line', '1 Jalan Satu', 'postcode', '47500', 'contact_phone', '+60 3 1234 5678',
    'contact_email', 'biz@example.test', 'description', 'Synthetic business')
$$;

create function tt.prof(p_org uuid, p_user text, p_data jsonb) returns void language plpgsql as $$
begin
  perform tt.act(p_user);
  perform public.save_business_profile(p_org, p_data);
  perform tt.pg();
end $$;

create function tt.rep(p_org uuid, p_user text) returns void language plpgsql as $$
begin
  perform tt.act(p_user);
  perform public.save_representative(p_org, 'Rep Person', 'owner', 'rep@example.test', '0123456789');
  perform tt.pg();
end $$;

-- Migration 274: the durable scan queue (leases, retries, terminal reasons, notifications).
select plan(33);

select tt.fresh_mitra();
select tt.mkuser(n) from unnest(array['tt_a_owner','tt_rev','tt_super']) n;
select tt.reg('A', tt.mkorg('business', 'Queue Org A', 'tt_a_owner'));
select tt.reg('M', tt.mkorg('mitra', 'Queue MITRA', 'tt_super', 'admin_super'));
select tt.addm(tt.oid('M'), 'tt_rev', 'admin_review');
select tt.prof(tt.oid('A'), 'tt_a_owner', tt.std('Alpha Foods', '202001012345'));
select tt.rep(tt.oid('A'), 'tt_a_owner');

-- Only this test's rows are due (rolled back afterwards).
update public.verification_documents set scan_next_at = null;
update public.supplier_documents set scan_next_at = null;
update public.product_media set scan_next_at = null;

create table tt.c (label text primary key, lease uuid, sha text);
grant select, insert, update, delete on tt.c to public;
create function tt.claim(p_label text) returns integer language plpgsql as $$
declare n integer;
begin
  perform tt.pg();
  delete from tt.c where label like p_label || '%';
  insert into tt.c select p_label, lease, sha256 from public.service_claim_scans(1) where id = tt.id(p_label);
  get diagnostics n = row_count;
  return n;
end $$;
create function tt.finish(p_label text, p_result text, p_sha text default null) returns text language sql as $$
  select public.service_finish_scan('verification', tt.id(p_label), c.lease, p_result, 'tt-engine', coalesce(p_sha, c.sha)) from tt.c c where c.label = p_label
$$;

select ok(not has_function_privilege('authenticated', 'public.service_claim_scans(integer, integer)', 'execute'), 'users cannot claim scans');
select ok(not has_function_privilege('authenticated', 'public.service_finish_scan(text, uuid, uuid, text, text, text)', 'execute'), 'users cannot record results');
select ok(not has_function_privilege('anon', 'public.service_requeue_scans(uuid)', 'execute'), 'anon cannot requeue');
select ok(not has_function_privilege('authenticated', 'public.service_list_scan_purges(integer)', 'execute'), 'users cannot list purges');

select tt.mkdoc('ok', tt.oid('A'), 'tt_a_owner', 'business_registration', 'ssm_certificate', 'pending');
select is(tt.claim('ok'), 1, 'a new pending document is due');
select is(tt.claim('zz'), 0, 'a leased document is not claimed twice');
select is((select scan_attempts from public.verification_documents where id = tt.id('ok')), 1, 'the claim counts an attempt');

-- A dead run: the lease runs out and the document is claimed again; the old lease can no longer write.
create temp table old_lease as select scan_lease from public.verification_documents where id = tt.id('ok');
insert into tt.c select 'ok', scan_lease, sha256 from public.verification_documents where id = tt.id('ok') on conflict (label) do update set lease = excluded.lease, sha = excluded.sha;
update public.verification_documents set scan_lease_until = now() - interval '1 second' where id = tt.id('ok');
select is((select count(*)::int from public.service_claim_scans(1) where id = tt.id('ok')), 1, 'a stale scanning document is recovered');
select is(tt.finish('ok', 'clean'), 'stale', 'the previous run cannot record a result');
update tt.c set lease = (select scan_lease from public.verification_documents where id = tt.id('ok')) where label = 'ok';
select is(tt.finish('ok', 'clean'), 'clean', 'the current lease records clean');
select is(tt.finish('ok', 'infected'), 'stale', 'recording twice changes nothing');
select is((select scan_status::text from public.verification_documents where id = tt.id('ok')), 'clean', 'still clean');

-- clean only for the registered bytes
select tt.mkdoc('sha', tt.oid('A'), 'tt_a_owner', 'business_registration', 'ssm_form', 'pending');
select tt.claim('sha');
select is(tt.finish('sha', 'clean', repeat('0', 64)), 'integrity', 'a different hash is never clean');

-- infected: rejected, purge pending, owner told
select tt.mkdoc('bad', tt.oid('A'), 'tt_a_owner', 'business_registration', 'business_licence', 'pending');
select tt.claim('bad');
select is(tt.finish('bad', 'infected'), 'infected', 'infected is recorded');
select ok((select scan_purge from public.verification_documents where id = tt.id('bad')), 'its object waits for removal');
select ok(exists (select 1 from public.service_list_scan_purges(100) where id = tt.id('bad')), 'and is listed for removal');
select public.service_complete_scan_purge('verification', tt.id('bad'));
select ok(not (select scan_purge from public.verification_documents where id = tt.id('bad')), 'removal is recorded');
select is((select count(*)::int from public.notifications where user_id = tt.uid('tt_a_owner') and kind = 'verification.file_rejected'), 1, 'the owner is notified');

-- encrypted: replacement required, never retried, cannot be sent for review
select tt.mkdoc('enc', tt.oid('A'), 'tt_a_owner', 'business_registration', 'business_licence', 'pending');
select tt.claim('enc');
select is(tt.finish('enc', 'encrypted'), 'encrypted', 'encrypted is recorded');
select is((select scan_status::text || ',' || scan_reason || ',' || (scan_next_at is null)::text from public.verification_documents where id = tt.id('enc')), 'failed,encrypted,true', 'it is terminal');
select tt.act('tt_a_owner');
select throws_ok($$ select public.submit_claim(tt.oid('A'), 'business_registration', array[tt.id('enc')], null) $$, 'PT409', 'documents_not_ready', 'a file that needs replacing cannot be sent');
select throws_ok($$ select public.get_document_access(tt.id('enc')) $$, 'PT403', 'document_not_available', 'nor downloaded');

-- outage: backoff, then give up and tell owner and reviewers; a reviewer can requeue
select tt.mkdoc('out', tt.oid('A'), 'tt_a_owner', 'business_registration', 'ssm_certificate', 'pending');
select tt.claim('out');
select is(tt.finish('out', 'unavailable'), 'unavailable', 'an outage is recorded');
select ok((select scan_next_at > now() + interval '1 minute' from public.verification_documents where id = tt.id('out')), 'and retried later');
update public.verification_documents set scan_next_at = now(), scan_attempts = 5 where id = tt.id('out');
select tt.claim('out');
select is(tt.finish('out', 'unavailable'), 'gave_up', 'the sixth failure stops retrying');
select is((select count(*)::int from public.notifications where kind = 'verification.scan_stuck' and user_id = tt.uid('tt_rev')), 1, 'reviewers are told');
insert into public.verification_claim_documents (claim_id, version, document_id) select claim_id, 1, id from public.verification_documents where id in (tt.id('out'), tt.id('enc'));
select is(public.service_requeue_scans((select claim_id from public.verification_documents where id = tt.id('out'))), 1, 'requeue restarts the failed one, not the one needing replacement');

-- VA-01: after 5 files were sent and more information was asked for, one can be replaced and the set sent again.
select tt.mkuser('tt_b_owner');
select tt.reg('B', tt.mkorg('business', 'Queue Org B', 'tt_b_owner'));
select tt.prof(tt.oid('B'), 'tt_b_owner', tt.std('Beta Foods', '202001099999'));
select tt.rep(tt.oid('B'), 'tt_b_owner');
select tt.mkdoc('b' || n, tt.oid('B'), 'tt_b_owner', 'business_registration', 'ssm_certificate', 'clean') from generate_series(1, 6) n;
select tt.act('tt_b_owner');
select lives_ok($$ select public.submit_claim(tt.oid('B'), 'business_registration', array[tt.id('b1'), tt.id('b2'), tt.id('b3'), tt.id('b4'), tt.id('b5')], null) $$, 'five files are sent');
select tt.setst((select id from public.verification_claims where org_id = tt.oid('B') and claim_type = 'business_registration'), 'needs_info');
select tt.act('tt_b_owner');
select throws_ok($$ select public.submit_claim(tt.oid('B'), 'business_registration', array[tt.id('b1'), tt.id('b2'), tt.id('b3'), tt.id('b4'), tt.id('b5'), tt.id('b6')], null) $$, 'PT422', 'document_count', 'six at once is still refused');
select lives_ok($$ select public.submit_claim(tt.oid('B'), 'business_registration', array[tt.id('b2'), tt.id('b3'), tt.id('b4'), tt.id('b5'), tt.id('b6')], null) $$, 'four earlier files and the replacement are sent again');
select tt.pg();
select is((select count(*)::int from public.verification_claim_documents j join public.verification_claims c on c.id = j.claim_id where c.org_id = tt.oid('B') and j.version = 2), 5, 'version 2 has five files');
select is((select count(*)::int from public.verification_claim_documents j join public.verification_claims c on c.id = j.claim_id where c.org_id = tt.oid('B') and j.version = 1), 5, 'version 1 keeps its five files');
select is((select count(*)::int from public.verification_documents where org_id = tt.oid('B') and removed_at is not null), 0, 'no file was removed');

select * from finish();
rollback;
