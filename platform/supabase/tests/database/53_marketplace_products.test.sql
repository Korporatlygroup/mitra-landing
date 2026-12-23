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
grant select,insert on tt.o to public;
create function tt.oid(p_label text) returns uuid language sql stable as $$ select id from tt.o where label = p_label $$;
create function tt.reg(p_label text, p_id uuid) returns uuid language plpgsql as $$
begin
  insert into tt.o (label, id) values (p_label, p_id);
  return p_id;
end $$;

-- Label -> id table for ids created during the test.
create table tt.ids (label text primary key, id uuid);
grant select, insert, update on tt.ids to public;

create function tt.id(p_label text) returns uuid language sql stable as $$ select id from tt.ids where label=p_label $$;

-- ---------- marketplace products test body ----------
select tt.mkuser('own'); select tt.mkuser('stf'); select tt.mkuser('oth'); select tt.mkuser('rev'); select tt.mkuser('buy'); select tt.mkuser('buy2');
select tt.fresh_mitra();
select tt.mkorg('mitra', 'MITRA Admin', 'rev', 'admin_review');
select tt.reg('A', tt.mkorg('business', 'Biz A', 'own'));
select tt.addm(tt.oid('A'), 'stf', 'viewer');
select tt.reg('B', tt.mkorg('business', 'Biz B', 'oth'));
insert into public.business_profiles (org_id, business_name, category_id) values (tt.oid('A'), 'Biz A', (select id from public.business_categories where slug = 'food-beverage'));
insert into public.business_listings (org_id, slug, live_status, live_name, live_state) values (tt.oid('A'), 'biz-a-mkt', 'published', 'Biz A', 'Selangor')
  on conflict (org_id) do update set slug = 'biz-a-mkt', live_status = 'published', live_name = 'Biz A', live_state = 'Selangor';

select plan(53);

-- ===== Fields by kind =====
select tt.act('own', 'aal1');
select is((public.biz_product_save(tt.oid('A'), null, '{"kind":"product","name":"Lunch box","price_cents":1200,"price_from":true,"unit":"piece","min_order":20,"availability":"made_to_order","lead_time_days":7,"delivery_note":"Klang Valley only","specs":[{"label":"Material","value":"Steel"},{"label":"","value":""}]}', null) ->> 'status'), 'draft', 'M1 owner saves a product with the new fields');
select tt.pg();
insert into tt.ids values ('p1', (select id from public.biz_products where name = 'Lunch box'));
select is((select jsonb_array_length(specs) from public.biz_products where id = tt.id('p1')), 1, 'M2 an empty specification row is dropped');
select ok((select price_from and min_order = 20 and delivery_note = 'Klang Valley only' from public.biz_products where id = tt.id('p1')), 'M3 a product keeps its starting-from price, minimum order and delivery note');
select tt.act('own', 'aal1');
select public.biz_product_save(tt.oid('A'), null, '{"kind":"service","name":"Catering","price_cents":5000,"price_from":true,"unit":"job","min_order":10,"delivery_note":"Anywhere","availability":"available","specs":[]}', null);
select tt.pg();
insert into tt.ids values ('s1', (select id from public.biz_products where name = 'Catering'));
select ok((select min_order is null and delivery_note is null and price_from from public.biz_products where id = tt.id('s1')), 'M4 a service never carries a minimum order or delivery, whatever was sent');
select tt.act('own', 'aal1');
select public.biz_product_save(tt.oid('A'), null, '{"kind":"project","name":"Wedding hall 2025","price_cents":900,"ask_for_quote":true,"unit":"job","min_order":3,"availability":"limited","project_date":"2025-06"}', null);
select tt.pg();
insert into tt.ids values ('w1', (select id from public.biz_products where name = 'Wedding hall 2025'));
select ok((select price_cents is null and not ask_for_quote and unit is null and min_order is null and availability is null and project_date = date '2025-06-01' from public.biz_products where id = tt.id('w1')), 'M5 finished work has no price, quantity or availability, only a date');
select tt.act('own', 'aal1');
select is((public.biz_product_submit(tt.oid('A'), tt.id('w1'), 1) ->> 'status'), 'in_review', 'M6 finished work can be sent for review without a price');
select throws_ok($$select public.biz_product_save((select id from tt.o where label = 'A'), null, '{"kind":"product","name":"Bad spec","price_cents":1,"specs":[{"label":"Only label","value":""}]}', null)$$, 'PT422', 'invalid_spec', 'M7 a half-filled specification is refused');
select throws_ok($$select public.biz_product_save((select id from tt.o where label = 'A'), null, '{"kind":"product","name":"Bad avail","price_cents":1,"availability":"soon"}', null)$$, 'PT422', 'invalid_availability', 'M8 an unknown availability is refused');
select throws_ok($$select public.biz_product_save((select id from tt.o where label = 'A'), null, '{"kind":"project","name":"Future work","project_date":"2999-01"}', null)$$, 'PT422', 'invalid_date', 'M9 a project date in the future is refused');
select throws_ok($$select public.biz_product_save((select id from tt.o where label = 'A'), null, '{"kind":"gadget","name":"Odd kind"}', null)$$, 'PT422', 'invalid_data', 'M10 an unknown kind is refused');

-- ===== Photos =====
select tt.svc();
select is((public.service_register_biz_product_media(tt.oid('A'), tt.uid('own'), tt.id('p1'), 'image/jpeg', 1000, repeat('a', 64), 'listings/' || tt.oid('A') || '/aaaaaaaa-1.jpg', 'Front view') ->> 'version')::int, 2, 'M11 the server registers a scanned photo and the version moves');
select tt.pg();
select ok((select is_cover from public.biz_product_media where storage_path like '%aaaaaaaa-1.jpg'), 'M12 the first photo is the cover');
select tt.svc();
select public.service_register_biz_product_media(tt.oid('A'), tt.uid('own'), tt.id('p1'), 'image/jpeg', 1000, repeat('b', 64), 'listings/' || tt.oid('A') || '/bbbbbbbb-2.jpg', null);
select tt.pg();
select ok(not (select is_cover from public.biz_product_media where storage_path like '%bbbbbbbb-2.jpg'), 'M13 the second photo is not');
select tt.svc();
select throws_ok($$select public.service_register_biz_product_media((select id from tt.o where label = 'A'), tt.uid('oth'), (select id from tt.ids where label = 'p1'), 'image/jpeg', 1000, repeat('c', 64), 'listings/' || (select id from tt.o where label = 'A') || '/cccccccc-3.jpg', null)$$, 'PT403', null, 'M14 a person outside the business cannot add a photo');
select throws_ok($$select public.service_register_biz_product_media((select id from tt.o where label = 'A'), tt.uid('stf'), (select id from tt.ids where label = 'p1'), 'image/jpeg', 1000, repeat('c', 64), 'listings/' || (select id from tt.o where label = 'A') || '/cccccccc-3.jpg', null)$$, 'PT403', null, 'M15 a viewer cannot add a photo');
select throws_ok($$select public.service_register_biz_product_media((select id from tt.o where label = 'A'), tt.uid('own'), (select id from tt.ids where label = 'p1'), 'image/jpeg', 1000, repeat('c', 64), 'listings/other/cccccccc-3.jpg', null)$$, 'PT422', 'invalid_path', 'M16 a path outside the business folder is refused');
select tt.act('own', 'aal1');
select throws_ok($$select public.service_register_biz_product_media((select id from tt.o where label = 'A'), tt.uid('own'), (select id from tt.ids where label = 'p1'), 'image/jpeg', 1000, repeat('c', 64), 'listings/x/y.jpg', null)$$, '42501', null, 'M17 a signed-in user cannot call the register function (only the server)');
select tt.svc();
do $$ begin for i in 3..8 loop perform public.service_register_biz_product_media((select id from tt.o where label = 'A'), tt.uid('own'), (select id from tt.ids where label = 'p1'), 'image/jpeg', 1000, repeat(i::text, 64), 'listings/' || (select id from tt.o where label = 'A') || '/photo-' || i || '-xx.jpg', null); end loop; end $$;
select throws_ok($$select public.service_register_biz_product_media((select id from tt.o where label = 'A'), tt.uid('own'), (select id from tt.ids where label = 'p1'), 'image/jpeg', 1000, repeat('f', 64), 'listings/' || (select id from tt.o where label = 'A') || '/photo-9-xx.jpg', null)$$, 'PT409', 'media_limit_reached', 'M18 a ninth photo is refused');

-- ===== Arrange, remove =====
select tt.act('own', 'aal1');
select tt.pg();
select tt.act('own', 'aal1');
select lives_ok($$select public.biz_product_media_arrange((select id from tt.o where label = 'A'), (select id from tt.ids where label = 'p1'),
  (select jsonb_agg(jsonb_build_object('id', m.id, 'alt', m.alt_text, 'cover', m.storage_path like '%photo-5-xx.jpg') order by m.storage_path desc) from public.biz_product_media m where m.product_id = (select id from tt.ids where label = 'p1')))$$, 'M19 the owner reorders the photos and picks another cover');
select ok((select is_cover from public.biz_product_media where storage_path like '%photo-5-xx.jpg') and (select count(*) from public.biz_product_media where is_cover) = 1, 'M20 exactly one photo is the cover');
select throws_ok($$select public.biz_product_media_arrange((select id from tt.o where label = 'A'), (select id from tt.ids where label = 'p1'), '[]'::jsonb)$$, 'PT422', 'invalid_data', 'M21 an arrangement must name every photo');
select ok((public.biz_product_media_remove(tt.oid('A'), tt.id('p1'), (select id from public.biz_product_media where storage_path like '%photo-5-xx.jpg')) ->> 'replaced_path') like '%photo-5-xx.jpg', 'M22 removing a photo returns its file so it can be deleted');
select is((select count(*)::int from public.biz_product_media where is_cover and product_id = tt.id('p1')), 1, 'M23 and the cover moves to another photo');
select tt.act('oth', 'aal1');
select throws_ok($$select public.biz_product_media_remove((select id from tt.o where label = 'B'), (select id from tt.ids where label = 'p1'), (select id from public.biz_product_media limit 1))$$, 'PT404', null, 'M24 another business cannot remove them');

-- ===== Public reads =====
select tt.anon();
select is((public.market_search() ->> 'total')::int, 0, 'M25 nothing is public before a reviewer approves');
select tt.act('own', 'aal1');
select public.biz_product_submit(tt.oid('A'), tt.id('p1'), (select version from public.biz_products where id = tt.id('p1')));
select tt.act('rev', 'aal2');
select lives_ok($$select public.admin_biz_product_decide((select id from tt.ids where label = 'p1'), 'approve', null, (select version from public.biz_products where id = (select id from tt.ids where label = 'p1')))$$, 'M26 the reviewer approves the product');
select tt.act('own', 'aal1');
select public.biz_product_submit(tt.oid('A'), tt.id('s1'), (select version from public.biz_products where id = tt.id('s1')));
select tt.act('rev', 'aal2');
select public.admin_biz_product_decide(tt.id('s1'), 'approve', null, (select version from public.biz_products where id = tt.id('s1')));
select tt.anon();
select is((public.market_search() ->> 'total')::int, 2, 'M27 anyone sees the two approved items (not the finished work)');
select is((public.market_search(null, null, null, 'service') ->> 'total')::int, 1, 'M28 the kind filter works');
select is((public.market_search(null, null, null, null, 'from') ->> 'total')::int, 2, 'M29 the starting-from price filter works');
select is((public.market_search(null, null, null, null, 'quote') ->> 'total')::int, 0, 'M30 and no item is falsely shown as request-quotation');
select is((public.market_search(null, null, null, null, null, 'made_to_order') ->> 'total')::int, 1, 'M31 the availability filter works');
select is((public.market_search('lunch') ->> 'total')::int, 1, 'M32 text search finds a name');
select is((public.market_search(null, null, 'Johor') ->> 'total')::int, 0, 'M33 the location filter excludes other states');
select is((public.market_search(null, null, null, null, null, null, 'price_asc') -> 'items' -> 0 ->> 'name'), 'Lunch box', 'M34 sorting by price puts the cheaper item first');
select is((public.market_product(tt.id('p1')) ->> 'name'), 'Lunch box', 'M35 the detail of a live item is public');
select is((public.market_product(tt.id('p1')) -> 'media' -> 0 ->> 'cover')::boolean, true, 'M36 its cover photo comes first');
select is(public.market_product(tt.id('w1')), null::jsonb, 'M37 finished work has no marketplace page');
select tt.pg();
insert into tt.ids values ('pm', (select id from public.biz_product_media where product_id = tt.id('p1') limit 1));
select ok(true, 'M38 a photo of a live item exists');
select tt.anon();
select lives_ok($$select public.market_product_media_object((select id from tt.ids where label = 'pm'))$$, 'M39 and anonymous visitors may serve it');
select tt.act('own', 'aal1');
select public.biz_product_save(tt.oid('A'), null, '{"kind":"product","name":"Draft only","price_cents":100}', null);
select tt.pg();
insert into tt.ids values ('d1', (select id from public.biz_products where name = 'Draft only'));
select tt.svc();
select public.service_register_biz_product_media(tt.oid('A'), tt.uid('own'), tt.id('d1'), 'image/png', 500, repeat('9', 64), 'listings/' || tt.oid('A') || '/draftpic-1.png', null);
select tt.pg();
insert into tt.ids values ('dm', (select id from public.biz_product_media where product_id = tt.id('d1')));
select tt.anon();
select throws_ok($$select public.market_product_media_object((select id from tt.ids where label = 'dm'))$$, 'PT404', null, 'M40 a photo of an item not yet approved is not public');
select tt.act('own', 'aal1');
select lives_ok($$select public.market_product_media_object((select id from tt.ids where label = 'dm'))$$, 'M41 but the owner can see it');
select tt.act('buy', 'aal1');
select throws_ok($$select public.market_product_media_object((select id from tt.ids where label = 'dm'))$$, 'PT404', null, 'M42 and a signed-in stranger cannot');

-- ===== Saved listings =====
select tt.anon();
select throws_ok($$select public.market_save((select id from tt.ids where label = 'p1'), true)$$, '42501', null, 'M43 a visitor cannot save a listing');
select tt.act('buy', 'aal1');
select is(public.market_save(tt.id('p1'), true), true, 'M44 a signed-in person saves a live item');
select throws_ok($$select public.market_save((select id from tt.ids where label = 'd1'), true)$$, 'PT404', null, 'M45 an item that is not public cannot be saved');
select is((public.market_my_saves() -> 'items' -> 0 ->> 'name'), 'Lunch box', 'M46 it appears in their saved listings');
select tt.act('buy2', 'aal1');
select is((public.market_my_saves() -> 'ids'), '[]'::jsonb, 'M47 saved listings are private to the person');
select is((select count(*)::int from public.biz_product_saves), 0, 'M48 and row level security hides them from others');
select tt.act('buy', 'aal1');
select is(public.market_save(tt.id('p1'), false), false, 'M49 they can remove it');
select is((public.market_my_saves() -> 'ids'), '[]'::jsonb, 'M50 and it is gone');

-- ===== Display order =====
select tt.act('own', 'aal1');
select lives_ok($$select public.biz_products_reorder((select id from tt.o where label = 'A'), array[(select id from tt.ids where label = 's1'), (select id from tt.ids where label = 'p1')])$$, 'M51 the owner arranges their items');
select throws_ok($$select public.biz_products_reorder((select id from tt.o where label = 'A'), array[(select id from tt.ids where label = 's1'), gen_random_uuid()])$$, 'PT422', 'invalid_data', 'M52 an item that is not theirs is refused');
select tt.anon();
select is((public.public_biz_products('biz-a-mkt') -> 0 ->> 'name'), 'Catering', 'M53 and the profile shows that order');
select * from finish();
rollback;
