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

create function tt.mkorg(p_owner text, p_org uuid) returns void language plpgsql as $$
begin
  insert into public.organisations (id, type, name, created_by) values (p_org, 'business', 'Org ' || p_owner, tt.uid(p_owner));
  insert into public.memberships (org_id, user_id, role, status) values (p_org, tt.uid(p_owner), 'owner', 'active')
  on conflict do nothing;
end $$;

select plan(11);
select tt.mkuser('m_owner');
select tt.mkuser('m_other');
select tt.mkorg('m_owner', '36000000-0000-4000-8000-000000000001');

select tt.act('m_owner');
select is(public.gov_save_profile('36000000-0000-4000-8000-000000000001',
  '{"needs":["grant"],"interests":["equipment","grants"],"target_markets":["IN"],"industries":["agriculture"],"funding_amount":30000,"halal":"applying"}'::jsonb, 0), 1,
  'interests and markets are saved');
select is(public.gov_get_profile('36000000-0000-4000-8000-000000000001') -> 'interests', '["equipment","grants"]'::jsonb, 'interests are returned to the business');
select is(public.gov_save_profile('36000000-0000-4000-8000-000000000001', '{"employees":3}'::jsonb, 1), 2, 'an older request without the new fields still saves');
select is(public.gov_get_profile('36000000-0000-4000-8000-000000000001') ->> 'funding_amount', '30000', 'absent fields keep their value');
select is(public.gov_save_profile('36000000-0000-4000-8000-000000000001', '{"funding_amount":"","interests":[]}'::jsonb, 2), 3, 'empty values clear');
select is(public.gov_get_profile('36000000-0000-4000-8000-000000000001') ->> 'funding_amount', null, 'the amount was cleared');
select throws_ok($$ select public.gov_save_profile('36000000-0000-4000-8000-000000000001', '{"interests":["lottery"]}'::jsonb, 3) $$, 'PT422', 'invalid_data', 'unknown interests are refused');
select tt.act('m_other');
select throws_ok($$ select public.gov_get_profile('36000000-0000-4000-8000-000000000001') $$, null, null, 'another account cannot read the business needs');

select tt.pg();
select is(private.gov_candidate_problem('{"name":"A grant","info_url":"https://a.example.test/x","funding_type":"grant","repayment_required":true}'::jsonb), 'grant_repayable', 'a grant cannot be repayable');
select is(private.gov_candidate_problem('{"name":"A fair","info_url":"https://a.example.test/x","funding_purposes":["gold"]}'::jsonb), 'funding_purposes', 'purposes are a controlled list');
select is(private.gov_canonical('{"name":"N","funding_purposes":["equipment"],"opportunity_type":"grant"}'::jsonb) -> 'funding_purposes', '["equipment"]'::jsonb, 'tags are kept in the stored version');

select * from finish();
rollback;
