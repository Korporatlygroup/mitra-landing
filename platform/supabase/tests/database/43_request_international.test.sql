-- International delivery, currencies, sourcing requirements and "Other, please specify" on buyer requests (20260701000260).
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

select plan(29);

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

select tt.prof(tt.oid('A'), 'tt_a_owner', tt.std2('Alpha Uniforms Wk7', '111111111111', 'tailoring-apparel', 'Selangor'));
select tt.prof(tt.oid('B'), 'tt_b_owner', tt.std2('Bravo Tailors Wk7', '222222222222', 'tailoring-apparel', 'Pulau Pinang'));
select tt.draft_and_submit(tt.oid('A'), 'tt_a_owner', tt.ddata('Custom uniforms for restaurants and shops',
  jsonb_build_array(tt.svc('tailoring-apparel', 'Custom uniforms', array['Selangor']))));
select tt.approve(tt.oid('A'), 'tt_rev');
select tt.draft_and_submit(tt.oid('B'), 'tt_b_owner', tt.ddata('Tailoring for events and offices',
  jsonb_build_array(tt.svc('tailoring-apparel', 'Event tailoring', array['Pulau Pinang']))));
select tt.approve(tt.oid('B'), 'tt_rev');
-- Bravo operates from India (the published copy is what matching reads).
select tt.pg();
update public.business_listings set live_country = 'IN' where org_id = tt.oid('B');

select ok(private.valid_region('IN', 'Tamil Nadu'), 'G1 an Indian state is a region of India');
select ok(not private.valid_region('IN', 'Selangor'), 'G2 a Malaysian state is not');
select ok(private.valid_request_currency('INR') and private.valid_request_currency('MYR') and not private.valid_request_currency('XXX'), 'G3 currencies are a fixed list');

select tt.act('tt_q_owner');
select throws_ok($$ select public.save_request_draft(tt.oid('Q'), null, 'key-wk-bad-01', '{"target_country":"ZZ"}'::jsonb, 0) $$, 'PT422', 'invalid_country', 'V1 unknown country');
select throws_ok($$ select public.save_request_draft(tt.oid('Q'), null, 'key-wk-bad-02', '{"target_country":"IN","target_region":"Selangor"}'::jsonb, 0) $$, 'PT422', 'invalid_region', 'V2 a region must belong to the country');
select throws_ok($$ select public.save_request_draft(tt.oid('Q'), null, 'key-wk-bad-03', '{"target_state":"Tamil Nadu"}'::jsonb, 0) $$, 'PT422', 'invalid_state', 'V3 Malaysia keeps its state list');
select throws_ok($$ select public.save_request_draft(tt.oid('Q'), null, 'key-wk-bad-04', '{"currency":"XXX"}'::jsonb, 0) $$, 'PT422', 'invalid_currency', 'V4 unknown currency');
select throws_ok($$ select public.save_request_draft(tt.oid('Q'), null, 'key-wk-bad-05', '{"category_slug":"other"}'::jsonb, 0) $$, 'PT422', 'category_other_required', 'V5 Other needs "please specify"');
select throws_ok($$ select public.save_request_draft(tt.oid('Q'), null, 'key-wk-bad-06', '{"category_slug":"other","category_other":"x"}'::jsonb, 0) $$, 'PT422', 'invalid_category_other', 'V6 one letter is not enough');

select tt.pg();
create table tt.cat_count as select count(*)::int as n from public.business_categories;
grant select on tt.cat_count to public;

select tt.act('tt_q_owner');
select lives_ok($$ select public.save_request_draft(tt.oid('Q'), null, 'key-wk-oth-01', '{"title":"Temple event supplies","category_slug":"other","category_other":"Temple event supplies"}'::jsonb, 0) $$, 'O1 Other with a description is saved');
select is((select custom_category from public.buyer_requests where idempotency_key = 'key-wk-oth-01'), 'Temple event supplies', 'O2 and kept on the request');
select is((public.list_buyer_requests(tt.oid('Q')) -> 0) ->> 'custom_category', 'Temple event supplies', 'O3 and shown after saving');
select tt.pg();
select is((select count(*)::int from public.business_categories), (select n from tt.cat_count), 'O4 no category was created');
select tt.act('tt_q_owner');
select lives_ok($$ select public.save_request_draft(tt.oid('Q'), (select id from public.buyer_requests where idempotency_key = 'key-wk-oth-01'), null, '{"category_slug":"tailoring-apparel","category_other":"ignored"}'::jsonb, 1) $$, 'O5 changing the category');
select is((select custom_category from public.buyer_requests where idempotency_key = 'key-wk-oth-01'), null, 'O6 clears the custom text');

-- a request for delivery in India, budget in rupees
select lives_ok($$ select public.save_request_draft(tt.oid('Q'), null, 'key-wk-ind-01', '{"title":"Office uniforms for Chennai","category_slug":"tailoring-apparel",
  "description":"Fifty sets of office uniforms, delivered to Chennai.","target_country":"IN","target_region":"Tamil Nadu","target_district":"Chennai",
  "currency":"INR","budget_min":"10000","budget_max":"50000","sourcing_requirements":"Invoice and packing list needed.","contact_phone":"+60 12 345 6789"}'::jsonb, 0) $$, 'I1 save an Indian request');
select tt.pg();
select tt.reg('REQ_IN', (select id from public.buyer_requests where idempotency_key = 'key-wk-ind-01'));
select is((select concat_ws('|', target_country, target_region, target_state, currency, budget_max::int) from public.buyer_requests where id = tt.oid('REQ_IN')), 'IN|Tamil Nadu|INR|50000', 'I2 stored as entered, with no Malaysian state and no conversion');
select tt.act('tt_q_owner');
select lives_ok($$ select public.set_request_visibility(tt.oid('REQ_IN'), 'eligible_sellers') $$, 'I3 open to eligible sellers');
select is((public.submit_request(tt.oid('REQ_IN'), 1)) ->> 'status', 'open', 'I4 an international request can be sent');
select tt.pg();
select is((select string_agg(seller_org_id::text, ',') from public.request_seller_matches where request_id = tt.oid('REQ_IN') and seller_org_id in (tt.oid('A'), tt.oid('B'))), tt.oid('B')::text,
  'I5 only the seller based in India is suggested');
select ok((select 'based_in_country' = any (reason_codes) from public.request_seller_matches where request_id = tt.oid('REQ_IN') and seller_org_id = tt.oid('B')), 'I6 and the reason says so');

-- a Malaysian request behaves as before
select tt.act('tt_r_owner');
select lives_ok($$ select public.save_request_draft(tt.oid('R'), null, 'key-wk-mys-01', '{"title":"Uniforms for our shop","category_slug":"tailoring-apparel",
  "description":"Twenty uniforms for our shop staff please.","target_state":"Selangor","budget_min":"100","budget_max":"900","contact_phone":"+60 12 345 6789"}'::jsonb, 0) $$, 'M1 save without naming a country or currency');
select tt.pg();
select tt.reg('REQ_MY', (select id from public.buyer_requests where idempotency_key = 'key-wk-mys-01'));
select is((select concat_ws('|', target_country, target_state, currency) from public.buyer_requests where id = tt.oid('REQ_MY')), 'MY|Selangor|MYR', 'M2 defaults stay Malaysia and ringgit');
select tt.act('tt_r_owner');
select public.set_request_visibility(tt.oid('REQ_MY'), 'eligible_sellers');
select is((public.submit_request(tt.oid('REQ_MY'), 1)) ->> 'status', 'open', 'M3 and it sends');

-- board filters
select tt.act('tt_b_owner');
select is((public.list_board_requests(tt.oid('B'), null, null, 0, 'IN'))->>'total', '1', 'F1 country filter');
select is((public.list_board_requests(tt.oid('B'), null, null, 0, 'IN', 'INR', 40000))->>'total', '1', 'F2 amount inside the range');
select is((public.list_board_requests(tt.oid('B'), null, null, 0, 'IN', 'INR', 60000))->>'total', '0', 'F3 amount above the range');
select is((public.list_board_requests(tt.oid('B'), null, null, 0, null, 'MYR'))->>'total', '0', 'F4 currencies are never converted');
select throws_ok($$ select public.list_board_requests(tt.oid('B'), null, null, 0, null, null, 10) $$, 'PT422', 'currency_required', 'F5 an amount needs a currency');

select * from finish();
rollback;
