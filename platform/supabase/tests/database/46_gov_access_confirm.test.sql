-- Signed-in access to the programme catalogue, and re-confirming a programme whose check has lapsed. Rolled back; synthetic data only.
begin;
create extension if not exists pgtap with schema extensions;

create schema tt;
grant usage on schema tt to public;
create table tt.u (name text primary key, id uuid not null default gen_random_uuid(), email text not null);
grant select on tt.u to public;
create function tt.mkuser(p_name text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid(); v_email text := p_name || '@example.test';
begin
  insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_id, 'authenticated', 'authenticated', v_email, now(), '{}'::jsonb, '{"consents":{"terms":"2026-07","privacy":"2026-07"}}'::jsonb, now(), now());
  insert into tt.u (name, id, email) values (p_name, v_id, v_email);
  return v_id;
end $$;
create function tt.uid(p_name text) returns uuid language sql stable as $$ select id from tt.u where name = p_name $$;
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

select tt.mkuser('adm'); select tt.mkuser('rev'); select tt.mkuser('pub'); select tt.mkuser('biz');
delete from public.organisations where type = 'mitra';
update private.bootstrap_state set completed_at = null, completed_user_id = null;
insert into public.organisations (id, type, name, created_by) values ('00000000-0000-4000-8000-000000042001', 'mitra', 'Synthetic staff', tt.uid('adm'));
insert into public.memberships (org_id, user_id, role) values
  ('00000000-0000-4000-8000-000000042001', tt.uid('adm'), 'admin_ops'),
  ('00000000-0000-4000-8000-000000042001', tt.uid('rev'), 'admin_review'),
  ('00000000-0000-4000-8000-000000042001', tt.uid('pub'), 'admin_content');

-- One published programme from a manual source, approved twenty days ago.
insert into public.gov_agencies (id, code, name, domain) values ('00000000-0000-4000-8000-000000042101', 'T42', 'Synthetic agency', 'example.test');
insert into public.gov_sources (id, agency_id, name, source_type, adapter, allowed_hosts, allowed_method)
values ('00000000-0000-4000-8000-000000042201', '00000000-0000-4000-8000-000000042101', 'Synthetic manual source', 'manual', 'manual', array['example.test'], 'manual_entry');
insert into public.gov_programmes (id, source_id, agency_id, external_key, slug, name, funding_type, publication_state, verification_status, application_status, last_checked_at, last_verified_at)
values ('00000000-0000-4000-8000-000000042301', '00000000-0000-4000-8000-000000042201', '00000000-0000-4000-8000-000000042101', 'k42', 'synthetic-42', 'Synthetic 42',
  'grant', 'published', 'verified', 'open', now() - interval '20 days', now() - interval '20 days');
insert into public.gov_programme_versions (id, programme_id, version_no, data, data_sha256, approved_by, approval_reason, detection_method)
values ('00000000-0000-4000-8000-000000042401', '00000000-0000-4000-8000-000000042301', 1,
  '{"name":"Synthetic 42","info_url":"https://example.test/p","rules":[{"field":"state","op":"in","value":["Johor"],"quote":"Synthetic condition"}]}'::jsonb,
  repeat('a', 64), tt.uid('pub'), 'synthetic', 'manual');
update public.gov_programmes set current_version_id = '00000000-0000-4000-8000-000000042401' where id = '00000000-0000-4000-8000-000000042301';

-- An article linked to it, with no conditions of its own.
insert into public.news_posts (id, title, summary, body, category, status, publish_at)
values ('00000000-0000-4000-8000-000000042501', 'Synthetic 42', 'Synthetic summary text.', 'Synthetic body text.', 'grants', 'published', now() - interval '1 minute');
insert into public.news_programmes (post_id, programme_id) values ('00000000-0000-4000-8000-000000042501', '00000000-0000-4000-8000-000000042301');
update public.gov_settings set enabled = false where key = 'publishing_enabled';

select plan(25);

-- ===== Signed-out callers =====
select tt.anon();
select is((select name from public.gov_public_programme('synthetic-42')), 'Synthetic 42', 'A0 anonymous can read the approved public projection');
select is((select application_status from public.gov_public_programme('synthetic-42')), 'unknown', 'A0b stale open status is downgraded to unknown');
select is((select benefits from public.gov_public_programme('synthetic-42')), '[]'::jsonb, 'A0c unavailable benefits remain empty');
select is((select count(*)::int from public.gov_list_public_programmes(100, 0)), 1, 'A0d public list is bounded and returns published rows');
select throws_ok($$select * from private.gov_public_programme_rows()$$, '42501', null, 'A0e private projection helper is not directly callable');
select throws_ok($$select * from public.gov_list_programmes()$$, '42501', null, 'A1 anonymous cannot list programmes');
select throws_ok($$select public.gov_get_programme('synthetic-42')$$, '42501', null, 'A2 anonymous cannot open a programme');
select throws_ok($$select * from public.gov_programmes$$, '42501', null, 'A3 anonymous cannot read the table');
select ok(not (public.news_conditions(array['00000000-0000-4000-8000-000000042501']::uuid[]) ? '00000000-0000-4000-8000-000000042501'),
  'A4 an article does not hand a programme''s conditions to anonymous callers');
select throws_ok($$select public.gov_confirm_programme('00000000-0000-4000-8000-000000042301', 'checked the page')$$, '42501', null, 'A5 anonymous cannot confirm');

-- ===== Members =====
select tt.act('biz');
select is((select name from public.gov_public_programme('synthetic-42')), 'Synthetic 42', 'B1 authenticated can read the same approved public projection');
select is((select count(*)::int from public.gov_public_programme('synthetic-42')), 1, 'B2 public projection returns only its fixed allow-listed row shape');
select is((select is_stale from public.gov_list_programmes() where slug = 'synthetic-42'), true, 'C1 a check older than the source window is stale');
select is((select application_status from public.gov_list_programmes() where slug = 'synthetic-42'), 'unknown', 'C2 and is not shown as open');
select ok(public.news_conditions(array['00000000-0000-4000-8000-000000042501']::uuid[]) ? '00000000-0000-4000-8000-000000042501', 'C3 a member sees inherited conditions');
select throws_ok($$select public.gov_confirm_programme('00000000-0000-4000-8000-000000042301', 'checked the page')$$, 'PT403', null, 'C4 a business user cannot confirm');
select tt.act('rev', 'aal2');
select throws_ok($$select public.gov_confirm_programme('00000000-0000-4000-8000-000000042301', 'checked the page')$$, 'PT403', null, 'C5 a reviewer cannot confirm');
select tt.act('pub', 'aal1');
select throws_ok($$select public.gov_confirm_programme('00000000-0000-4000-8000-000000042301', 'checked the page')$$, 'PT403', null, 'C6 a publisher without a second factor cannot');
select tt.act('pub', 'aal2');
select throws_ok($$select public.gov_confirm_programme('00000000-0000-4000-8000-000000042301', 'checked the page')$$, 'PT409', 'publishing_disabled', 'C7 the publishing switch applies');
select tt.pg();
update public.gov_settings set enabled = true where key = 'publishing_enabled';
select tt.act('pub', 'aal2');
select throws_ok($$select public.gov_confirm_programme('00000000-0000-4000-8000-000000042301', 'no')$$, 'PT422', 'reason', 'C8 a reason is required');
select lives_ok($$select public.gov_confirm_programme('00000000-0000-4000-8000-000000042301', 'checked the official page, unchanged')$$, 'C9 a publisher confirms');
select tt.act('biz');
select is((select is_stale::text || '/' || application_status from public.gov_list_programmes() where slug = 'synthetic-42'), 'false/open', 'C10 members see it as checked again');
select tt.pg();
select is((select count(*)::int from public.gov_events where event = 'programme.confirmed' and programme_id = '00000000-0000-4000-8000-000000042301'), 1, 'C11 the confirmation is recorded');
insert into public.gov_change_proposals (source_id, programme_id, external_key, kind, candidate, candidate_sha256)
values ('00000000-0000-4000-8000-000000042201', '00000000-0000-4000-8000-000000042301', 'k42', 'change', '{"name":"Synthetic 42"}', repeat('b', 64));
select tt.act('pub', 'aal2');
select throws_ok($$select public.gov_confirm_programme('00000000-0000-4000-8000-000000042301', 'checked the page')$$, 'PT409', 'pending_change', 'C12 a waiting change must be decided first');

select is((select column_default from information_schema.columns where table_schema = 'public' and table_name = 'gov_sources' and column_name = 'freshness_hours'), '336', 'a new source keeps a check for 14 days');

select * from finish();
rollback;
