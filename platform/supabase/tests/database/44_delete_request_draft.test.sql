-- Deleting a request that was never sent (20260701000261).
-- Everything below runs inside one transaction that is rolled back: no data survives the test file. Synthetic users only.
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


-- ---------- Phase 3 helpers ----------
create function tt.std2(p_name text, p_ssm text, p_cat text, p_state text) returns jsonb language sql immutable as $$
  select tt.std(p_name, p_ssm) || jsonb_build_object('category_slug', p_cat, 'state', p_state)
$$;
create function tt.svc(p_cat text, p_name text, p_areas text[], p_nat boolean default false, p_minqty text default null,
  p_unit text default null, p_lead text default null) returns jsonb language sql immutable as $$
  select jsonb_build_object('name', p_name, 'category_slug', p_cat, 'nationwide', p_nat, 'areas', to_jsonb(p_areas),
    'min_order_qty', p_minqty, 'min_order_unit', p_unit, 'lead_time_days', p_lead)
$$;
create function tt.ddata(p_head text, p_services jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_object('headline', p_head, 'description', 'We make quality products for local customers across Malaysia.',
    'services', p_services, 'portfolio', '[{"title":"Wedding order","description":"200 pieces"}]'::jsonb,
    'show_phone', true, 'public_phone', '+60 3 9999 0000')
$$;
-- save the draft at its current version, then submit (as the given owner)
create function tt.draft_and_submit(p_org uuid, p_user text, p_data jsonb) returns void language plpgsql as $$
declare v int;
begin
  perform tt.pg();
  select coalesce((select draft_version from public.business_listings where org_id = p_org), 0) into v;
  perform tt.act(p_user);
  perform public.save_listing_draft(p_org, p_data, v);
  perform public.submit_listing(p_org, v + 1);
  perform tt.pg();
end $$;
create function tt.approve(p_org uuid, p_rev text) returns void language plpgsql as $$
declare v int;
begin
  perform tt.pg();
  select draft_version into v from public.business_listings where org_id = p_org;
  perform tt.act(p_rev, 'aal2');
  perform public.review_listing(p_org, 'approve', null, v);
  perform tt.pg();
end $$;
create function tt.mkreq(p_label text, p_org uuid, p_user text, p_key text, p_title text, p_cat text, p_state text,
  p_qty text, p_unit text, p_share boolean default false, p_needed text default null) returns jsonb language plpgsql as $$
declare d jsonb; r jsonb;
begin
  perform tt.act(p_user);
  d := public.save_request_draft(p_org, null, p_key, jsonb_build_object('title', p_title, 'category_slug', p_cat,
    'description', 'We need this made and delivered, please reply with what you can do.', 'target_state', p_state,
    'quantity', p_qty, 'unit', p_unit, 'needed_by', p_needed, 'share_contact', p_share,
    'contact_phone', '+60 12 345 6789', 'contact_email', 'buyer@example.test'), 0);
  r := public.submit_request((d ->> 'id')::uuid, (d ->> 'version')::int);
  perform tt.pg();
  insert into tt.ids (label, id) values (p_label, (d ->> 'id')::uuid);
  return r;
end $$;
create function tt.cands(p_req uuid) returns text language sql stable as $$
  select coalesce(string_agg(seller_org_id::text, ',' order by seller_org_id), '') from public.request_seller_matches
  where request_id = p_req and status = 'candidate' and seller_org_id in (tt.oid('A'), tt.oid('B'), tt.oid('C'))
$$;

select plan(11);

select tt.fresh_mitra();
select tt.mkuser(n) from unnest(array['tt_a_owner','tt_b_owner','tt_q_owner','tt_q_viewer','tt_r_owner','tt_x_user','tt_rev','tt_sup','tt_super','tt_ops']) n;
select tt.reg('A', tt.mkorg('business', 'Alpha Uniforms', 'tt_a_owner'));
select tt.reg('B', tt.mkorg('business', 'Bravo Tailors', 'tt_b_owner'));
select tt.reg('Q', tt.mkorg('buyer', 'Quick Buyer', 'tt_q_owner'));
select tt.addm(tt.oid('Q'), 'tt_q_viewer', 'viewer');
select tt.reg('R', tt.mkorg('buyer', 'Rapid Buyer', 'tt_r_owner'));
select tt.reg('M', tt.mkorg('mitra', 'W MITRA', 'tt_super', 'admin_super'));
select tt.addm(tt.oid('M'), 'tt_rev', 'admin_review');
select tt.addm(tt.oid('M'), 'tt_sup', 'admin_support');
select tt.addm(tt.oid('M'), 'tt_ops', 'admin_ops');

select tt.act('tt_q_owner');
select lives_ok($$ select public.save_request_draft(tt.oid('Q'), null, 'key-del-0001', '{"title":"A draft to delete","category_slug":"tailoring-apparel",
  "description":"This draft will be deleted again soon.","target_state":"Selangor","contact_phone":"+60 12 345 6789"}'::jsonb, 0) $$, 'D1 a draft with contact details');
select lives_ok($$ select public.save_request_draft(tt.oid('Q'), null, 'key-del-0002', '{"title":"A request that is sent","category_slug":"tailoring-apparel",
  "description":"This one is sent and must stay where it is.","target_state":"Selangor","contact_phone":"+60 12 345 6789"}'::jsonb, 0) $$, 'D2 another draft');
select tt.pg();
select tt.reg('DRAFT', (select id from public.buyer_requests where idempotency_key = 'key-del-0001'));
select tt.reg('SENT', (select id from public.buyer_requests where idempotency_key = 'key-del-0002'));
select tt.act('tt_q_owner');
select is((public.submit_request(tt.oid('SENT'), 1)) ->> 'status', 'open', 'D3 sent');
select tt.anon();
select throws_ok($$ select public.delete_request_draft(tt.oid('DRAFT')) $$, '42501', null, 'D4 visitors cannot call it');
select tt.act('tt_x_user');
select throws_ok($$ select public.delete_request_draft(tt.oid('DRAFT')) $$, 'PT404', 'not_found', 'D5 an outsider learns nothing');
select tt.act('tt_r_owner');
select throws_ok($$ select public.delete_request_draft(tt.oid('DRAFT')) $$, 'PT404', 'not_found', 'D6 nor can another organisation');
select tt.act('tt_q_viewer');
select throws_ok($$ select public.delete_request_draft(tt.oid('DRAFT')) $$, 'PT404', 'not_found', 'D7 nor a member without request:post');
select tt.act('tt_q_owner');
select throws_ok($$ select public.delete_request_draft(tt.oid('SENT')) $$, 'PT409', 'request_not_draft', 'D8 a sent request is kept');
select lives_ok($$ select public.delete_request_draft(tt.oid('DRAFT')) $$, 'D9 the owner deletes the draft');
select tt.pg();
select is((select count(*)::int from public.buyer_requests where id = tt.oid('DRAFT')) + (select count(*)::int from public.buyer_request_private where request_id = tt.oid('DRAFT')), 0,
  'D10 the draft and its private contact details are gone');
select is((select count(*)::int from public.audit_log where action = 'request.draft_deleted' and entity_id = tt.oid('DRAFT')::text), 1, 'D11 and it was recorded');

select * from finish();
rollback;
