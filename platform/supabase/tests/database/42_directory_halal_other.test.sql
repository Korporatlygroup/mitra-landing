-- Migration 250: "Other, please specify", product categories and halal status, and the Halal / Non-halal buyer filter.
-- Everything runs inside one transaction that is rolled back. Synthetic users only (@example.test).
begin;
create extension if not exists pgtap with schema extensions;

create schema tt;
grant usage on schema tt to public;
create table tt.u (name text primary key, id uuid not null default gen_random_uuid(), email text not null);
grant select on tt.u to public;
create table tt.o (label text primary key, id uuid not null);
grant select on tt.o to public;

create function tt.mkuser(p_name text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid(); v_email text := p_name || '@example.test';
begin
  insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_id, 'authenticated', 'authenticated', v_email, now(), '{}'::jsonb,
    '{"consents":{"terms":"2026-07","privacy":"2026-07"}}'::jsonb, now(), now());
  insert into tt.u (name, id, email) values (p_name, v_id, v_email);
  return v_id;
end $$;
create function tt.uid(p_name text) returns uuid language sql stable as $$ select id from tt.u where name = p_name $$;
create function tt.oid(p_label text) returns uuid language sql stable as $$ select id from tt.o where label = p_label $$;
create function tt.act(p_name text, p_aal text default 'aal1') returns void language plpgsql as $$
declare v tt.u;
begin
  reset role;
  select * into v from tt.u where name = p_name;
  perform set_config('request.jwt.claims', json_build_object('sub', v.id, 'role', 'authenticated', 'email', v.email, 'aal', p_aal)::text, true);
  set local role authenticated;
end $$;
create function tt.anon() returns void language plpgsql as $$
begin reset role; perform set_config('request.jwt.claims', '', true); set local role anon; end $$;
create function tt.pg() returns void language plpgsql as $$
begin reset role; perform set_config('request.jwt.claims', '', true); end $$;
create function tt.mkorg(p_label text, p_type public.org_type, p_name text, p_owner text, p_role public.member_role default 'owner')
returns uuid language plpgsql as $$
declare v_org uuid;
begin
  perform tt.pg();
  insert into public.organisations (type, name, created_by) values (p_type, p_name, tt.uid(p_owner)) returning id into v_org;
  insert into public.memberships (org_id, user_id, role) values (v_org, tt.uid(p_owner), p_role);
  insert into tt.o (label, id) values (p_label, v_org);
  return v_org;
end $$;
create function tt.addm(p_org uuid, p_user text, p_role public.member_role) returns void language plpgsql as $$
begin perform tt.pg(); insert into public.memberships (org_id, user_id, role) values (p_org, tt.uid(p_user), p_role); end $$;
create function tt.std(p_name text, p_cat text) returns jsonb language sql immutable as $$
  select jsonb_build_object('business_name', p_name, 'category_slug', p_cat, 'registration_status', 'unregistered',
    'state', 'Selangor', 'district', 'Petaling', 'address_line', '1 Jalan Satu', 'postcode', '47500',
    'contact_phone', '+60 3 1234 5678', 'contact_email', 'biz@example.test', 'description', 'Synthetic business')
$$;
create function tt.prof(p_org uuid, p_user text, p_data jsonb) returns void language plpgsql as $$
begin perform tt.act(p_user); perform public.save_business_profile(p_org, p_data); perform tt.pg(); end $$;
create function tt.cats(p_org uuid) returns text language sql stable as $$
  select coalesce(string_agg(c.slug, ',' order by pc.position), '') from public.business_profile_categories pc
  join public.business_categories c on c.id = pc.category_id where pc.org_id = p_org
$$;
create function tt.publish(p_org uuid, p_user text, p_rev text, p_service_cat text) returns void language plpgsql as $$
declare v int;
begin
  perform tt.pg();
  select coalesce((select draft_version from public.business_listings where org_id = p_org), 0) into v;
  perform tt.act(p_user);
  perform public.save_listing_draft(p_org, jsonb_build_object('headline', 'Synthetic headline Zq7 for tests',
    'description', 'We serve local customers across Malaysia with synthetic test products.',
    'services', jsonb_build_array(jsonb_build_object('name', 'Synthetic service', 'category_slug', p_service_cat, 'nationwide', true, 'areas', '[]'::jsonb))), v);
  perform public.submit_listing(p_org, v + 1);
  perform tt.act(p_rev, 'aal2');
  perform public.review_listing(p_org, 'approve', null, v + 1);
  perform tt.pg();
end $$;
create function tt.slug(p_org uuid) returns text language sql stable security definer as $$ select slug from public.business_listings where org_id = p_org $$;
create function tt.found(p jsonb, p_org uuid) returns boolean language sql stable as $$
  select exists (select 1 from jsonb_array_elements(p -> 'items') i where i ->> 'slug' = tt.slug(p_org))
$$;

select plan(43);

select tt.mkuser(n) from unnest(array['tt_f_owner', 'tt_o_owner', 'tt_n_owner', 'tt_q_owner', 'tt_x_user', 'tt_rev', 'tt_super']) n;
select tt.mkorg('F', 'business', 'Food Vk4', 'tt_f_owner');
select tt.mkorg('O', 'business', 'Other Vk4', 'tt_o_owner');
select tt.mkorg('N', 'business', 'Nonhalal Vk4', 'tt_n_owner');
select tt.mkorg('Q', 'business', 'Quiet Vk4', 'tt_q_owner');
do $$ begin
  if exists (select 1 from public.organisations where type = 'mitra') then
    insert into tt.o (label, id) select 'M', id from public.organisations where type = 'mitra' limit 1;
  else
    perform tt.mkorg('M', 'mitra', 'Vk4 MITRA', 'tt_super', 'admin_super');
  end if;
end $$;
select tt.addm(tt.oid('M'), 'tt_rev', 'admin_review');

-- ============================ PRIVILEGES ============================
select ok(has_function_privilege('authenticated', 'public.save_business_profile(uuid, jsonb)', 'execute'), 'G1 owners still save their profile');
select ok(not has_function_privilege('anon', 'public.save_business_profile(uuid, jsonb)', 'execute'), 'G2 anon cannot');
select ok(not has_function_privilege('authenticated', 'private.save_business_profile_base(uuid, jsonb)', 'execute'), 'G3 the wrapped function is private');
select ok(not has_function_privilege('authenticated', 'private.clean_listing_draft_base(jsonb, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'private.validate_product_data_base(jsonb, boolean)', 'execute'), 'G4 so are the other wrapped functions');
select ok(not has_table_privilege('authenticated', 'public.biz_products', 'insert,update,delete'), 'G5 no direct product writes');

-- ============================ OTHER, PLEASE SPECIFY ============================
select tt.act('tt_o_owner');
select throws_ok($$ select public.save_business_profile(tt.oid('O'), tt.std('Other Vk4', 'other')) $$, 'PT422', 'category_other_required', 'O1 Other without words is refused');
select throws_ok($$ select public.save_business_profile(tt.oid('O'), tt.std('Other Vk4', 'other') || '{"category_other":" x "}') $$, 'PT422', 'invalid_category_other', 'O2 one character is not enough');
select throws_ok($$ select public.save_business_profile(tt.oid('O'), tt.std('Other Vk4', 'other') || jsonb_build_object('category_other', E'two\nlines')) $$, 'PT422', 'invalid_category_other', 'O3 one line only');
select tt.pg();
select is((select count(*)::int from public.business_profiles where org_id = tt.oid('O')), 0, 'O4 a refused save stores nothing');
select tt.prof(tt.oid('O'), 'tt_o_owner', tt.std('Other Vk4', 'other') || '{"category_other":"  Kite making Vk4  "}');
select is((select category_other from public.business_profiles where org_id = tt.oid('O')), 'Kite making Vk4', 'O5 the words are kept, trimmed');
select is((select count(*)::int from public.business_categories where name_en ilike '%kite%'), 0, 'O6 no category is created from them');
select tt.prof(tt.oid('O'), 'tt_o_owner', '{"district":"Klang"}');
select is((select category_other from public.business_profiles where org_id = tt.oid('O')), 'Kite making Vk4', 'O7 a save of other fields keeps them');
select tt.act('tt_x_user');
select is((select count(*)::int from public.business_profiles where org_id = tt.oid('O')), 0, 'O8 a non-member cannot read the profile');

select tt.act('tt_o_owner');
select throws_ok($$ select public.save_listing_draft(tt.oid('O'), '{"services":[{"name":"Kites","category_slug":"other","nationwide":true,"areas":[]}]}', 0) $$,
  'PT422', 'category_other_required', 'O9 a service filed under Other needs words too');
select lives_ok($$ select public.save_listing_draft(tt.oid('O'), jsonb_build_object('headline', 'Synthetic kites for tests',
  'description', 'We make synthetic kites for local test customers.',
  'services', '[{"name":"Kites","category_slug":"other","category_other":"Festival kites","nationwide":true,"areas":[]}]'::jsonb,
  'portfolio', '[{"title":"Big kite","category_slug":"other","category_other":"Show kites"}]'::jsonb), 0) $$, 'O10 with words it is saved');
select public.submit_listing(tt.oid('O'), 1);
select tt.act('tt_rev', 'aal2');
select public.review_listing(tt.oid('O'), 'approve', null, 1);
select tt.pg();
select is((select live_category_other from public.business_listings where org_id = tt.oid('O')), 'Kite making Vk4', 'O11 approval publishes the profile words');
select is((select category_other from public.business_services where org_id = tt.oid('O')), 'Festival kites', 'O12 and the service words');
select is((select category_other from public.business_portfolio where org_id = tt.oid('O')), 'Show kites', 'O13 and the example words');
select tt.anon();
select is(public.get_listing(tt.slug(tt.oid('O'))) ->> 'category_other', 'Kite making Vk4', 'O14 the public page carries them');
select ok(tt.found(public.search_listings(p_q => 'kite making vk4'), tt.oid('O')), 'O15 keyword search finds them');

-- ============================ PRODUCTS ============================
select tt.prof(tt.oid('F'), 'tt_f_owner', tt.std('Food Vk4', 'retail-shop'));
select tt.publish(tt.oid('F'), 'tt_f_owner', 'tt_rev', 'retail-shop');
create table tt.p (label text primary key, id uuid not null);
grant select, insert on tt.p to public;
select tt.act('tt_f_owner');
select throws_ok($$ select public.biz_product_save(tt.oid('F'), null, '{"name":"Mystery","category_slug":"other"}', null) $$, 'PT422', 'category_other_required', 'B1 a product under Other needs words');
select throws_ok($$ select public.biz_product_save(tt.oid('F'), null, '{"name":"Cake","category_slug":"no-such"}', null) $$, 'PT422', 'invalid_category', 'B2 unknown category');
select throws_ok($$ select public.biz_product_save(tt.oid('F'), null, '{"name":"Cake","category_slug":"bakery","halal_status":"certified"}', null) $$, 'PT422', 'invalid_halal', 'B3 unknown halal status');
insert into tt.p select 'cake', (public.biz_product_save(tt.oid('F'), null, '{"name":"Cake Vk4","category_slug":"bakery","halal_status":"halal","price_cents":100}', null) ->> 'id')::uuid;
insert into tt.p select 'lamp', (public.biz_product_save(tt.oid('F'), null, '{"name":"Lamp Vk4","category_slug":"other","category_other":"Oil lamps Vk4","halal_status":"non_halal","price_cents":100}', null) ->> 'id')::uuid;
insert into tt.p select 'old', (public.biz_product_save(tt.oid('F'), null, '{"name":"Old item Vk4","price_cents":100}', null) ->> 'id')::uuid;
select tt.pg();
select is((select halal_status from public.biz_products where id = (select id from tt.p where label = 'cake')), 'halal', 'B4 a food product keeps its status');
select is((select halal_status || '|' || category_other from public.biz_products where id = (select id from tt.p where label = 'lamp')), 'not_specified|Oil lamps Vk4', 'B5 a non-food product has no halal status');
select ok((select category_id is null and halal_status = 'not_specified' from public.biz_products where id = (select id from tt.p where label = 'old')), 'B6 a product without a category stays valid');
select tt.anon();
select ok(not tt.found(public.search_listings(p_q => 'Vk4', p_halal => 'halal'), tt.oid('F')), 'B7 a draft product publishes nothing');
select tt.pg();
update public.biz_products set status = 'live' where org_id = tt.oid('F');
select tt.anon();
select ok(tt.found(public.search_listings(p_q => 'Vk4', p_halal => 'halal'), tt.oid('F')), 'B8 a live halal product is found under Halal');
select ok(not tt.found(public.search_listings(p_q => 'Vk4', p_halal => 'non_halal'), tt.oid('F')), 'B9 and not under Non-halal');
select ok(tt.found(public.search_listings(p_categories => array['bakery']), tt.oid('F')), 'B10 the category filter finds live products');
select ok(tt.found(public.search_listings(p_categories => array['food-beverage'], p_halal => 'halal', p_country => 'MY', p_state => 'Selangor'), tt.oid('F')),
  'B11 Food and beverage covers the food group, together with the other filters');
select ok(tt.found(public.search_listings(p_q => 'oil lamps vk4'), tt.oid('F')), 'B12 keyword search finds a product custom category');
select is((select count(*)::int from jsonb_array_elements(public.public_biz_products(tt.slug(tt.oid('F')))) x where x ->> 'halal_status' = 'halal'), 1, 'B13 the public products say which is halal');

-- ============================ BUSINESS HALAL FILTER ============================
select tt.prof(tt.oid('N'), 'tt_n_owner', tt.std('Nonhalal Vk4', 'restaurants') || '{"halal_status":"not_halal"}');
select tt.prof(tt.oid('Q'), 'tt_q_owner', tt.std('Quiet Vk4', 'restaurants'));
-- A private business help answer only: it must never make the business public as halal.
select tt.pg();
insert into public.gov_assistance_profiles (org_id, halal) values (tt.oid('Q'), 'certified');
select tt.publish(tt.oid('N'), 'tt_n_owner', 'tt_rev', 'restaurants');
select tt.publish(tt.oid('Q'), 'tt_q_owner', 'tt_rev', 'restaurants');
select tt.anon();
select ok(tt.found(public.search_listings(p_q => 'Vk4', p_halal => 'non_halal'), tt.oid('N')), 'H1 declared non-halal is found under Non-halal');
select ok(not tt.found(public.search_listings(p_q => 'Vk4', p_halal => 'halal'), tt.oid('N')), 'H2 and not under Halal');
select ok(not tt.found(public.search_listings(p_q => 'Vk4', p_halal => 'non_halal'), tt.oid('Q')), 'H3 not specified is never non-halal');
select ok(not tt.found(public.search_listings(p_q => 'Vk4', p_halal => 'halal'), tt.oid('Q')), 'H4 and a private answer is never published as halal');
select ok(tt.found(public.search_listings(p_q => 'Vk4'), tt.oid('Q')), 'H5 it appears under All');
select throws_ok($$ select public.search_listings(p_halal => 'unspecified') $$, 'PT422', 'invalid_halal', 'H6 there is no filter for not specified');

-- ============================ PARTNER DRAFT RULE ============================
select tt.pg();
select ok('category_other_required' = any (private.validate_product_data('{"category_slug":"other"}', true)), 'V1 a partner product under Other cannot be submitted without words');
select ok(not ('category_other_required' = any (private.validate_product_data('{"category_slug":"other","category_other":"Brass lamps"}', true))), 'V2 with words it can');
select ok(not ('category_other_required' = any (private.validate_product_data('{"category_slug":"other"}', false))), 'V3 a draft may still be incomplete');
select ok('invalid_category_other' = any (private.validate_product_data('{"category_other":"x"}', false)), 'V4 the words are checked in drafts');

select * from finish();
rollback;
