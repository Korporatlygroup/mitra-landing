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

-- Release A (migration 273): unscanned evidence may be sent for review; it can never be approved or downloaded.
select plan(28);

select tt.fresh_mitra();
select tt.mkuser(n) from unnest(array['tt_a_owner','tt_a_manager','tt_b_owner','tt_c_owner','tt_rev','tt_super']) n;
select tt.reg('A', tt.mkorg('business', 'Unscanned Org A', 'tt_a_owner'));
select tt.addm(tt.oid('A'), 'tt_a_manager', 'manager');
select tt.reg('B', tt.mkorg('business', 'Other Org B', 'tt_b_owner'));
select tt.reg('C', tt.mkorg('business', 'Flood Org C', 'tt_c_owner'));
select tt.reg('M', tt.mkorg('mitra', 'Unscanned MITRA', 'tt_super', 'admin_super'));
select tt.addm(tt.oid('M'), 'tt_rev', 'admin_review');
select tt.prof(tt.oid('A'), 'tt_a_owner', tt.std('Alpha Foods', '202001012345'));
select tt.rep(tt.oid('A'), 'tt_a_owner');
select tt.prof(tt.oid('B'), 'tt_b_owner', tt.std('Beta Foods', '201801011111'));

select tt.mkdoc('p', tt.oid('A'), 'tt_a_owner', 'business_registration', 'ssm_certificate', 'pending');
select tt.mkdoc('f', tt.oid('A'), 'tt_a_owner', 'business_registration', 'ssm_form', 'failed');
select tt.mkdoc('i', tt.oid('A'), 'tt_a_owner', 'business_registration', 'business_licence', 'pending');
select tt.mkdoc('r', tt.oid('A'), 'tt_a_owner', 'business_registration', 'business_licence', 'pending');
select public.service_set_scan_result(tt.id('i'), 'infected', 'tt-engine');
update public.verification_documents set removed_at = now() where id = tt.id('r');
insert into tt.ids select 'claim', id from public.verification_claims where org_id = tt.oid('A') and claim_type = 'business_registration';

-- grants and search_path survive CREATE OR REPLACE
select ok(not has_function_privilege('anon', 'public.submit_claim(uuid, public.claim_type, uuid[], text)', 'execute'), 'anon cannot submit');
select ok(has_function_privilege('authenticated', 'public.submit_claim(uuid, public.claim_type, uuid[], text)', 'execute'), 'authenticated can submit');
select ok(not has_function_privilege('authenticated', 'public.service_register_document(uuid, uuid, public.claim_type, public.doc_type, text, text, bigint, text, text, public.scan_status, text)', 'execute'), 'users cannot register documents');
select ok((select bool_and(prosecdef and proconfig @> array['search_path=""']) from pg_proc where proname in ('submit_claim', 'service_register_document') and pronamespace = 'public'::regnamespace), 'security definer with an empty search_path');

-- refusals
select tt.act('tt_a_owner');
select throws_ok($$ select public.submit_claim(tt.oid('A'), 'business_registration', array[tt.id('i')], null) $$, 'PT409', 'documents_not_ready', 'an infected document is refused');
select throws_ok($$ select public.submit_claim(tt.oid('A'), 'business_registration', array[tt.id('r')], null) $$, 'PT409', 'documents_not_ready', 'a removed document is refused');
select throws_ok($$ select public.submit_claim(tt.oid('A'), 'business_registration', array[tt.id('p'), tt.id('i')], null) $$, 'PT409', 'documents_not_ready', 'one infected document refuses the whole submission');

-- another organisation
select tt.act('tt_b_owner');
select throws_ok($$ select public.submit_claim(tt.oid('A'), 'business_registration', array[tt.id('p')], null) $$, 'PT403', 'forbidden', 'another organisation cannot submit for this one');
select throws_ok($$ select public.submit_claim(tt.oid('B'), 'business_registration', array[tt.id('p')], null) $$, 'PT409', 'documents_not_ready', 'another organisation''s document cannot be attached');
select throws_ok($$ select public.get_document_access(tt.id('p')) $$, 'PT404', 'not_found', 'another organisation cannot reach the document');
select is((select count(*)::int from public.verification_documents where org_id = tt.oid('A')), 0, 'another organisation cannot see the metadata');

-- pending and failed are accepted
select tt.act('tt_a_owner');
select lives_ok($$ select public.submit_claim(tt.oid('A'), 'business_registration', array[tt.id('p'), tt.id('f')], null) $$, 'pending and failed documents can be sent for review');
select tt.pg();
select is((select status::text from public.verification_claims where id = tt.id('claim')), 'submitted', 'the claim is submitted');
select is((select string_agg(scan_status::text, ',' order by scan_status::text) from public.verification_documents where id in (tt.id('p'), tt.id('f'))), 'failed,pending', 'submitting marks nothing clean');

-- unscanned files are not downloadable by anyone
select tt.act('tt_a_owner');
select throws_ok($$ select public.get_document_access(tt.id('p')) $$, 'PT403', 'document_not_available', 'owner cannot download a pending file');
select throws_ok($$ select public.get_document_access(tt.id('f')) $$, 'PT403', 'document_not_available', 'owner cannot download a failed file');
select tt.act('tt_a_manager');
select throws_ok($$ select public.get_document_access(tt.id('p')) $$, 'PT403', 'document_not_available', 'manager cannot download a pending file');
select tt.act('tt_rev', 'aal2');
select throws_ok($$ select public.get_document_access(tt.id('p')) $$, 'PT403', 'document_not_available', 'reviewer cannot download a pending file');
select throws_ok($$ select public.get_document_access(tt.id('f')) $$, 'PT403', 'document_not_available', 'reviewer cannot download a failed file');

-- decide_claim is unchanged: no approval, but the reviewer can still answer
select throws_ok($$ select public.decide_claim(tt.id('claim'), 'approve', 'enough evidence supplied', 1) $$, 'PT409', 'evidence_not_clean', 'unscanned evidence cannot be approved');
select lives_ok($$ select public.decide_claim(tt.id('claim'), 'request_info', 'please send another copy', 1) $$, 'request for information is possible');
select tt.act('tt_a_owner');
select lives_ok($$ select public.submit_claim(tt.oid('A'), 'business_registration', array[tt.id('p'), tt.id('f')], null) $$, 'the owner can send again');
select tt.act('tt_rev', 'aal2');
select lives_ok($$ select public.decide_claim(tt.id('claim'), 'reject', 'not the right document', 2) $$, 'rejection is possible');
select tt.act('tt_a_owner');
select lives_ok($$ select public.submit_claim(tt.oid('A'), 'business_registration', array[tt.id('p'), tt.id('f')], null) $$, 'and sent a third time');

-- once a scanner clears the files, the queue drains and approval works
select tt.pg();
select ok((select count(*) from public.service_list_unscanned_documents(100) l where l.id in (tt.id('p'), tt.id('f'))) = 2, 'the rescan queue lists submitted pending and failed documents');
select public.service_set_scan_result(tt.id('p'), 'clean', 'tt-engine');
select public.service_set_scan_result(tt.id('f'), 'clean', 'tt-engine');
select tt.act('tt_rev', 'aal2');
select lives_ok($$ select public.decide_claim(tt.id('claim'), 'approve', 'enough evidence supplied', 3) $$, 'approval works once every file is clean');

-- flood bound: 50 unremoved documents per organisation, unscanned or not
select tt.pg();
select tt.mkdoc('c' || g, tt.oid('C'), 'tt_c_owner', 'business_location', 'address_proof', 'pending') from generate_series(1, 50) g;
select throws_ok($$ select tt.mkdoc('c51', tt.oid('C'), 'tt_c_owner', 'business_location', 'address_proof', 'pending') $$, 'PT409', 'document_limit_reached', 'the 51st document of one organisation is refused');
select lives_ok($$ select tt.mkdoc('a-more', tt.oid('A'), 'tt_a_owner', 'business_location', 'address_proof', 'pending') $$, 'other organisations are unaffected');

select * from finish();
rollback;
