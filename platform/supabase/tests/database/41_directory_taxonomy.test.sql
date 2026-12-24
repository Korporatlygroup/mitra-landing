-- Migration 247: category taxonomy, up to three categories per business, operating country and the public halal declaration.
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

select plan(71);

-- ============================ TAXONOMY ============================
select is((select count(*)::int from public.business_category_groups), 15, 'T1 fifteen industry groups (travel and tourism added by 330)');
select is((select count(*)::int from public.business_categories where active), 114, 'T2 114 active categories (six travel and tourism added by 330)');
select is((select count(*)::int from public.business_categories where slug in ('food-beverage','retail-shop','tailoring-apparel','beauty-wellness',
  'home-services','education-training','tech-digital','manufacturing','agriculture','transport-logistics','events-hospitality','professional-services','other')),
  13, 'T3 every original slug is kept');
select is_empty($$ select slug from public.business_categories where group_slug is null or name_ms is null or name_ta is null or name_en is null
  or icon is null or slug !~ '^[a-z0-9-]{2,40}$' $$, 'T4 every category has a group, three labels, an icon and a valid slug');
select col_not_null('public', 'business_categories', 'group_slug', 'T5 group is required from now on');
select is((select array_agg(slug order by slug) from public.business_categories where halal_applicable),
  array['bakery','beverages','catering','food-beverage','food-distribution','food-manufacturing','frozen-packaged-food','grocery',
        'hawker-stalls','home-food','restaurants','spices-condiments'], 'T6 halal applies to the food-related categories only');

-- No lost assignments: every existing profile and published listing holds its primary category at position 1.
select is_empty($$ select bp.org_id from public.business_profiles bp where not exists (select 1 from public.business_profile_categories pc
  where pc.org_id = bp.org_id and pc.category_id = bp.category_id and pc.position = 1) $$, 'T7 every business profile keeps its category as primary');
select is_empty($$ select l.org_id from public.business_listings l where l.live_status = 'published' and not exists (
  select 1 from public.business_listing_categories lc where lc.org_id = l.org_id and lc.category_id = l.live_category_id and lc.position = 1) $$,
  'T8 every published listing keeps its category as primary');
select is((select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'business_profiles' and column_name = 'country' and is_nullable = 'NO' and column_default like '%MY%'), 1, 'T9 profiles default to Malaysia (existing rows took the default when the column was added)');

-- ============================ PRIVILEGES ============================
select ok(not has_table_privilege('anon', 'public.business_category_groups', 'select'), 'G1 anon cannot read groups directly');
select ok(not has_table_privilege('anon', 'public.business_profile_categories', 'select'), 'G2 anon cannot read profile categories');
select ok(not has_table_privilege('anon', 'public.business_listing_categories', 'select'), 'G3 anon cannot read listing categories');
select ok(not has_table_privilege('authenticated', 'public.business_listing_categories', 'insert,update,delete'), 'G4 no direct writes to the published copy');
select ok(not has_table_privilege('authenticated', 'public.business_profile_categories', 'insert,update,delete'), 'G5 no direct writes to profile categories');
select ok(not has_table_privilege('authenticated', 'public.business_category_groups', 'insert,update,delete'), 'G6 no direct writes to groups');
select ok(has_function_privilege('anon', 'public.search_listings(text, text, text, integer, integer, text[], text, text)', 'execute'), 'G7 anon can search');
select ok(not has_function_privilege('authenticated', 'private.valid_country(text)', 'execute'), 'G8 helpers are private');
select ok((select relrowsecurity from pg_class where oid = 'public.business_profile_categories'::regclass)
  and (select relrowsecurity from pg_class where oid = 'public.business_listing_categories'::regclass)
  and (select relrowsecurity from pg_class where oid = 'public.business_category_groups'::regclass), 'G9 RLS is on for the three new tables');

-- ============================ SETUP ============================
select tt.mkuser(n) from unnest(array['tt_f_owner', 'tt_f_viewer', 'tt_r_owner', 'tt_s_owner', 'tt_x_user', 'tt_rev', 'tt_super']) n;
select tt.mkorg('F', 'business', 'Food Zq7', 'tt_f_owner');
select tt.addm(tt.oid('F'), 'tt_f_viewer', 'viewer');
select tt.mkorg('R', 'business', 'Retail Zq7', 'tt_r_owner');
select tt.mkorg('S', 'business', 'Singapore Zq7', 'tt_s_owner');
-- The platform organisation is a singleton: reuse it when the database already has one.
do $$ begin
  if exists (select 1 from public.organisations where type = 'mitra') then
    insert into tt.o (label, id) select 'M', id from public.organisations where type = 'mitra' limit 1;
  else
    perform tt.mkorg('M', 'mitra', 'Zq7 MITRA', 'tt_super', 'admin_super');
  end if;
end $$;
select tt.addm(tt.oid('M'), 'tt_rev', 'admin_review');
select tt.prof(tt.oid('F'), 'tt_f_owner', tt.std('Food Zq7 Kitchen', 'food-beverage'));
select tt.prof(tt.oid('R'), 'tt_r_owner', tt.std('Retail Zq7 Store', 'retail-shop'));
select tt.prof(tt.oid('S'), 'tt_s_owner', tt.std('Singapore Zq7 Traders', 'wholesale-trading'));

-- ============================ UP TO THREE CATEGORIES ============================
select is(tt.cats(tt.oid('F')), 'food-beverage', 'C1 a profile saved the old way holds one category');
select tt.prof(tt.oid('F'), 'tt_f_owner', '{"category_slugs":["catering","food-beverage","retail-shop"]}');
select is(tt.cats(tt.oid('F')), 'catering,food-beverage,retail-shop', 'C2 three categories in the given order');
select is((select c.slug from public.business_profiles bp join public.business_categories c on c.id = bp.category_id where bp.org_id = tt.oid('F')),
  'catering', 'C3 the first is the primary in business_profiles.category_id');
select tt.act('tt_f_owner');
select throws_ok($$ select public.save_business_profile(tt.oid('F'), '{"category_slugs":["catering","bakery","grocery","restaurants"]}') $$,
  'PT422', 'too_many_categories', 'C4 at most three categories');
select throws_ok($$ select public.save_business_profile(tt.oid('F'), '{"category_slugs":["catering","catering"]}') $$,
  'PT422', 'invalid_category', 'C5 no duplicate categories');
select throws_ok($$ select public.save_business_profile(tt.oid('F'), '{"category_slugs":["catering","no-such-category"]}') $$,
  'PT422', 'invalid_category', 'C6 unknown categories are refused');
select throws_ok($$ select public.save_business_profile(tt.oid('F'), '{"category_slugs":[]}') $$,
  'PT422', 'category_required', 'C7 at least one category');
select tt.act('tt_f_viewer');
select throws_ok($$ select public.save_business_profile(tt.oid('F'), '{"category_slugs":["bakery"]}') $$, 'PT403', 'forbidden', 'C8 a viewer cannot change categories');
select is((select count(*)::int from public.business_profile_categories where org_id = tt.oid('F')), 3, 'C9 a member can read the business categories');
select tt.act('tt_x_user');
select is((select count(*)::int from public.business_profile_categories where org_id = tt.oid('F')), 0, 'C10 a non-member reads none');
select tt.pg();
-- The older single-category call still works and keeps the other choices.
select tt.prof(tt.oid('F'), 'tt_f_owner', '{"category_slug":"food-beverage"}');
select is(tt.cats(tt.oid('F')), 'food-beverage,retail-shop', 'C11 changing only the primary keeps the other categories');
select tt.prof(tt.oid('F'), 'tt_f_owner', '{"category_slugs":["food-beverage","catering"]}');
select is(tt.cats(tt.oid('F')), 'food-beverage,catering', 'C12 removing a category');
-- The primary mirror holds whatever path writes the column.
update public.business_profiles set category_id = (select id from public.business_categories where slug = 'bakery') where org_id = tt.oid('R');
select is(tt.cats(tt.oid('R')), 'bakery', 'C13 position 1 follows business_profiles.category_id');
select tt.prof(tt.oid('R'), 'tt_r_owner', '{"category_slugs":["retail-shop"]}');

-- ============================ COUNTRY ============================
select is((select country from public.business_profiles where org_id = tt.oid('R')), 'MY', 'N1 operating country defaults to Malaysia');
select tt.act('tt_s_owner');
select throws_ok($$ select public.save_business_profile(tt.oid('S'), '{"country":"XX"}') $$, 'PT422', 'invalid_country', 'N2 not an ISO 3166-1 code');
select throws_ok($$ select public.save_business_profile(tt.oid('S'), '{"incorporation_country":"ZZ"}') $$, 'PT422', 'invalid_country', 'N3 incorporation country is checked too');
select tt.prof(tt.oid('S'), 'tt_s_owner', '{"country":"sg","region":"Central Region","incorporation_country":"SG"}');
select is((select country || '|' || coalesce(state, '-') || '|' || region || '|' || incorporation_country from public.business_profiles where org_id = tt.oid('S')),
  'SG|-|Central Region|SG', 'N4 outside Malaysia: country code, free region, no Malaysian state');
select throws_ok($$ update public.business_profiles set state = 'Johor' where org_id = tt.oid('S') $$, '23514', null, 'N5 a Malaysian state cannot sit on a non-Malaysian profile');
select tt.prof(tt.oid('R'), 'tt_r_owner', '{"country":"MY","region":"ignored","state":"Johor"}');
select is((select coalesce(region, '-') || '|' || state from public.business_profiles where org_id = tt.oid('R')), '-|Johor', 'N6 in Malaysia the state is used and region is cleared');

-- ============================ HALAL DECLARATION ============================
select tt.prof(tt.oid('F'), 'tt_f_owner', jsonb_build_object('halal_status', 'certified_declared', 'halal_issuer', 'Synthetic Halal Body',
  'halal_cert_ref', 'SYN-0001', 'halal_expiry', (current_date + 200)::text));
select is((select halal_status || '|' || halal_issuer || '|' || halal_cert_ref from public.business_profiles where org_id = tt.oid('F')),
  'certified_declared|Synthetic Halal Body|SYN-0001', 'H1 a food business declares a certificate');
select tt.act('tt_f_owner');
select throws_ok($$ select public.save_business_profile(tt.oid('F'), jsonb_build_object('halal_expiry', (current_date - 1)::text)) $$,
  'PT422', 'invalid_halal_expiry', 'H2 an expiry in the past is refused');
select throws_ok($$ select public.save_business_profile(tt.oid('F'), '{"halal_status":"verified"}') $$, 'PT422', 'invalid_halal', 'H3 unknown status');
select tt.prof(tt.oid('R'), 'tt_r_owner', '{"halal_status":"certified_declared","halal_issuer":"Synthetic Halal Body"}');
select is((select halal_status || '|' || coalesce(halal_issuer, '-') from public.business_profiles where org_id = tt.oid('R')), 'not_provided|-',
  'H4 without a food-related category nothing is stored');
select throws_ok($$ update public.business_profiles set halal_status = 'self_declared_suitable', halal_issuer = 'X Body' where org_id = tt.oid('F') $$,
  '23514', null, 'H5 issuer, reference and expiry belong to a declared certificate only');

-- ============================ PUBLISHED SNAPSHOT AND SEARCH ============================
select tt.publish(tt.oid('F'), 'tt_f_owner', 'tt_rev', 'catering');
select tt.publish(tt.oid('R'), 'tt_r_owner', 'tt_rev', 'retail-shop');
select tt.publish(tt.oid('S'), 'tt_s_owner', 'tt_rev', 'wholesale-trading');
-- A business with a private assistance-profile halal answer but no public declaration.
insert into public.gov_assistance_profiles (org_id, halal) values (tt.oid('R'), 'certified');

select tt.act('tt_f_viewer');
select is((select count(*)::int from public.business_listing_categories where org_id = tt.oid('F')), 2, 'P0a a member reads the published copy');
select tt.act('tt_x_user');
select is((select count(*)::int from public.business_listing_categories where org_id = tt.oid('F')), 0, 'P0b a non-member does not');

select tt.anon();
select is((public.get_listing(tt.slug(tt.oid('F'))) -> 'halal' ->> 'status'), 'certified_declared', 'P1 the declaration is public after review');
select is((public.get_listing(tt.slug(tt.oid('F'))) -> 'halal' ->> 'issuer'), 'Synthetic Halal Body', 'P2 the profile shows the issuer');
select is((select i -> 'halal' ? 'issuer' from jsonb_array_elements((public.search_listings('Food Zq7')) -> 'items') i limit 1), false,
  'P3 the card carries the status only');
select is((select string_agg(x ->> 'slug', ',') from jsonb_array_elements(public.get_listing(tt.slug(tt.oid('F'))) -> 'categories') x),
  'food-beverage,catering', 'P4 the published categories, in order');
select is(public.get_listing(tt.slug(tt.oid('R'))) -> 'halal', 'null'::jsonb, 'P5 no halal block for a business without a food category');
select is(public.get_listing(tt.slug(tt.oid('S'))) ->> 'country', 'SG', 'P6 the operating country is public');
select tt.pg();
-- Even a forced value is not shown where halal does not apply; the private assistance answer is never shown.
update public.business_listings set live_halal_status = 'self_declared_suitable' where org_id = tt.oid('R');
select tt.anon();
select is(public.get_listing(tt.slug(tt.oid('R'))) -> 'halal', 'null'::jsonb, 'P7 a halal value is hidden when no food category applies');
select ok(public.get_listing(tt.slug(tt.oid('R')))::text !~* 'certified', 'P8 the private assistance-profile halal answer does not appear');
select ok(tt.found(public.search_listings(p_q => 'Zq7', p_halal => 'suitable'), tt.oid('F'))
  and not tt.found(public.search_listings(p_q => 'Zq7', p_halal => 'suitable'), tt.oid('R')), 'P9 halal filter: declared certificate found, non-food excluded');
select ok(tt.found(public.search_listings(p_q => 'Zq7', p_halal => 'certified'), tt.oid('F')), 'P10 the certified filter finds a valid declared certificate');
select ok(not tt.found(public.search_listings(p_q => 'Zq7', p_halal => 'suitable'), tt.oid('S')), 'P11 not_provided never matches a positive filter');
select ok(tt.found(public.search_listings(p_q => 'katering'), tt.oid('F')), 'P12 search matches category labels in Malay, case-insensitive');
select ok(tt.found(public.search_listings(p_q => 'ATERIN', p_country => 'MY'), tt.oid('F')), 'P13 partial match in English');
select ok(tt.found(public.search_listings(p_categories => array['catering', 'bakery']), tt.oid('F'))
  and not tt.found(public.search_listings(p_categories => array['catering', 'bakery']), tt.oid('R')), 'P14 multi-category filter');
select ok(tt.found(public.search_listings(p_q => 'Zq7', p_country => 'SG'), tt.oid('S'))
  and not tt.found(public.search_listings(p_q => 'Zq7', p_country => 'MY'), tt.oid('S')), 'P15 country filter');
select throws_ok($$ select public.search_listings(p_country => 'SG', p_state => 'Johor') $$, 'PT422', 'invalid_state', 'P16 a Malaysian state needs Malaysia');
select throws_ok($$ select public.search_listings(p_halal => 'yes') $$, 'PT422', 'invalid_halal', 'P17 unknown halal filter');
select throws_ok($$ select public.search_listings(p_country => 'XX') $$, 'PT422', 'invalid_country', 'P18 unknown country');
select is(jsonb_array_length(public.search_listings() -> 'groups'), 15, 'P19 the search payload carries the groups');
select ok((select (x ->> 'n')::int >= 1 from jsonb_array_elements(public.search_listings() -> 'categories') x where x ->> 'slug' = 'catering'),
  'P20 and per-category counts');
select tt.pg();
-- Products and services by name.
insert into public.biz_products (org_id, kind, name, status) values (tt.oid('R'), 'product', 'Brass oil lamp Zq7x', 'live');
select tt.anon();
select ok(tt.found(public.search_listings(p_q => 'oil lamp zq7x'), tt.oid('R')), 'P21 search matches live product names');
select tt.pg();

-- The private assistance answer itself is unchanged.
select is((select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.gov_assistance_profiles'::regclass and conname ilike '%halal%'),
  'CHECK ((halal = ANY (ARRAY[''certified''::text, ''applying''::text, ''not_certified''::text, ''not_applicable''::text])))', 'X1 private halal field unchanged');
select is((select halal from public.gov_assistance_profiles where org_id = tt.oid('R')), 'certified', 'X2 and its value is not touched');

-- A weaker declaration applies to the public page at once.
select tt.prof(tt.oid('F'), 'tt_f_owner', '{"halal_status":"self_declared_suitable"}');
select is((select live_halal_status || '|' || coalesce(live_halal_issuer, '-') from public.business_listings where org_id = tt.oid('F')),
  'self_declared_suitable|-', 'W1 dropping a certificate updates the public page at once');
select tt.prof(tt.oid('F'), 'tt_f_owner', '{"halal_status":"not_provided"}');
select is((select live_halal_status from public.business_listings where org_id = tt.oid('F')), 'not_provided', 'W2 withdrawing removes it');
select tt.prof(tt.oid('F'), 'tt_f_owner', '{"halal_status":"self_declared_suitable"}');
select is((select live_halal_status from public.business_listings where org_id = tt.oid('F')), 'self_declared_suitable', 'W3 a new declaration on an approved page is public at once');
-- A business outside Malaysia serving "nationwide" is not matched to a Malaysian state.
update public.business_services set nationwide = true, areas = '{}', category_id = (select id from public.business_categories where slug = 'catering') where org_id = tt.oid('S');
insert into public.buyer_requests (id, buyer_org_id, created_by, category_id, title, description, target_state)
values ('00000000-0000-4000-8000-000000000f41', tt.oid('R'), gen_random_uuid(), (select id from public.business_categories where slug = 'catering'),
  'Synthetic request', 'Synthetic description', 'Johor');
select private.compute_candidates('00000000-0000-4000-8000-000000000f41', false);
select is((select count(*)::int from public.request_seller_matches where request_id = '00000000-0000-4000-8000-000000000f41' and seller_org_id = tt.oid('S')),
  0, 'W4 overseas nationwide is not a match for a Malaysian state');

select * from finish();
rollback;
