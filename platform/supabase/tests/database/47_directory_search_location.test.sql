-- Migration 272: the directory text search matches location and service category names.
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

select plan(9);

select tt.mkuser(n) from unnest(array['tt_l_owner', 'tt_rev', 'tt_super']) n;
select tt.mkorg('L', 'business', 'Place Wm8', 'tt_l_owner');
do $$ begin
  if exists (select 1 from public.organisations where type = 'mitra') then
    insert into tt.o (label, id) select 'M', id from public.organisations where type = 'mitra' limit 1;
  else
    perform tt.mkorg('M', 'mitra', 'Wm8 MITRA', 'tt_super', 'admin_super');
  end if;
end $$;
select tt.addm(tt.oid('M'), 'tt_rev', 'admin_review');

select tt.prof(tt.oid('L'), 'tt_l_owner', tt.std('Place Wm8', 'retail-shop') || '{"district":"Skudai Wm8","state":"Johor"}');
select tt.publish(tt.oid('L'), 'tt_l_owner', 'tt_rev', 'restaurants');
create table tt.c as select name_en, name_ms, name_ta from public.business_categories where slug = 'restaurants';
grant select on tt.c to public;

select tt.anon();
select ok(tt.found(public.search_listings(p_q => 'johor'), tt.oid('L')), 'S1 found by its state');
select ok(tt.found(public.search_listings(p_q => 'skudai wm8'), tt.oid('L')), 'S2 found by its district');
select ok(tt.found(public.search_listings(p_q => (select name_en from tt.c)), tt.oid('L')), 'S3 found by a service category name');
select ok(tt.found(public.search_listings(p_q => (select name_ms from tt.c)), tt.oid('L')), 'S4 in Malay');
select ok(tt.found(public.search_listings(p_q => (select name_ta from tt.c)), tt.oid('L')), 'S5 and in Tamil');
select ok(not tt.found(public.search_listings(p_q => 'no such place wm8'), tt.oid('L')), 'S6 other words still find nothing');
select tt.pg();
update public.business_listings set live_country = 'IN', live_state = null, live_district = null, live_region = 'Chennai Wm8' where org_id = tt.oid('L');
select tt.anon();
select ok(tt.found(public.search_listings(p_q => 'chennai wm8'), tt.oid('L')), 'S7 a business outside Malaysia is found by its city or region');
select tt.pg();
update public.organisations set status = 'suspended' where id = tt.oid('L');
select tt.anon();
select ok(not tt.found(public.search_listings(p_q => 'chennai wm8'), tt.oid('L')), 'S8 never for a suspended organisation');
select ok(has_function_privilege('anon', 'public.search_listings(text, text, text, integer, integer, text[], text, text)', 'execute'), 'S9 visitors can still search');

select * from finish();
rollback;
