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

create function tt.pg() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

select plan(11);
select tt.mkuser('ga'); select tt.mkuser('gb');
select tt.act('ga');
select set_config('tt.org', public.create_org('business', 'Guide Org A')::text, true);

select lives_ok($$select public.set_guide_progress('welcome', null, 1, 'dismissed', 0)$$, 'G1 a person records the welcome answer');
select lives_ok($$select public.set_guide_progress('welcome', null, 1, 'completed', 0)$$, 'G2 saving again updates the same row');
select is((select count(*)::int from public.guide_progress where guide_key = 'welcome'), 1, 'G3 one row per person and guide');
select lives_ok($$select public.set_guide_progress('owner-start', current_setting('tt.org')::uuid, 2, 'started', 3)$$, 'G4 a member records tour progress for their organisation');
select throws_ok($$select public.set_guide_progress('Bad Key!', null, 1, 'started', 0)$$, 'PT422', 'invalid_data', 'G5 a malformed key is refused');
select throws_ok($$select public.set_guide_progress('welcome', null, 1, 'hacked', 0)$$, 'PT422', 'invalid_data', 'G6 an unknown status is refused');

select tt.act('gb');
select is((select count(*)::int from public.guide_progress), 0, 'G7 another person sees none of it');
select throws_ok($$select public.set_guide_progress('owner-start', current_setting('tt.org')::uuid, 1, 'started', 0)$$, 'PT404', null, 'G8 a non-member cannot write for that organisation');
select throws_ok($$insert into public.guide_progress (user_id, guide_key, version, status) values (tt.uid('gb'), 'x1', 1, 'started')$$, '42501', null, 'G9 direct writes are refused');

select tt.anon();
select throws_ok($$select public.set_guide_progress('welcome', null, 1, 'dismissed', 0)$$, '42501', null, 'G10 anon cannot call it');
select tt.pg();
select is((select count(*)::int from public.guide_progress), 2, 'G11 two rows exist in total');

select * from finish();
rollback;
