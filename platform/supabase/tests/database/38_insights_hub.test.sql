-- Business Insights hub: who may edit and publish, what the public sees, and the anonymous counters. Rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(24);

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select ('00000000-0000-4000-8000-0000000003' || n)::uuid, 'authenticated', 'authenticated', 'hub.' || n || '@example.test', now(), '{}'::jsonb,
  '{"consents":{"terms":"2026-07","privacy":"2026-07"}}'::jsonb, now(), now()
from unnest(array['81', '82', '83']) n;

delete from public.organisations where type = 'mitra';
insert into public.organisations (id, type, name) values ('00000000-0000-4000-8000-000000000380', 'mitra', 'INOK staff (test)');
insert into public.memberships (org_id, user_id, role, status) values
  ('00000000-0000-4000-8000-000000000380', '00000000-0000-4000-8000-000000000381', 'admin_editor', 'active'),
  ('00000000-0000-4000-8000-000000000380', '00000000-0000-4000-8000-000000000382', 'admin_content', 'active');

create function pg_temp.act(p_n text) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000003' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text, true); $$;

create temp table t (id uuid, slug text);
grant all on t to authenticated, anon, service_role;

select pg_temp.act('81');
set local role authenticated;
insert into t (id) select (public.admin_news_save(null, '{"title":"Loans for farm equipment","summary":"What to prepare before applying.","body":"Plain explanation of the steps.","category":"equipment","language":"en"}', null) ->> 'id')::uuid;
select isnt_empty($$ select 1 from t where id is not null $$, 'an editor can create a draft');
select lives_ok($$ select public.admin_insight_save((select id from t), '{"keywords":["Agriculture"],"markets":["MY","IN"],"featured":true,"social_summary":"Before you apply."}') $$, 'and add the article fields');
select lives_ok($$ select public.admin_news_set_status((select id from t), 'in_review', null, 1) $$, 'and send it for review');
select throws_ok($$ select public.admin_news_set_status((select id from t), 'published', null, 2) $$, 'PT403', null, 'an editor cannot publish');
select throws_ok($$ select public.insight_get((select id::text from t)) $$, 'PT404', null, 'a draft in review is not readable');

select pg_temp.act('83');
select throws_ok($$ select public.admin_news_save(null, '{"title":"Not allowed","summary":"Should be refused.","body":"No permission to write.","category":"news"}', null) $$, 'PT404', null, 'an ordinary account cannot create articles');
select throws_ok($$ select public.admin_insight_save((select id from t), '{}') $$, 'PT404', null, 'or change them');

select pg_temp.act('82');
select lives_ok($$ select public.admin_news_set_status((select id from t), 'published', null, 2) $$, 'a publisher can publish');
update t set slug = (select public.insight_get(t.id::text) ->> 'slug');

select pg_temp.act('81');
select throws_ok($$ select public.admin_news_set_status((select id from t), 'draft', null, 3) $$, 'PT403', null, 'an editor cannot unpublish');
select throws_ok($$ select public.admin_insight_save((select id from t), '{"featured":false}') $$, 'PT403', null, 'or alter a published article');

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select is((select public.insight_get(slug) ->> 'title' from t), 'Loans for farm equipment', 'anyone can read a published article by its address');
select ok((select slug ~ '^loans-for-farm-equipment-[a-f0-9]{6}$' from t), 'the address is readable and unique');
select ok((select public.insight_get(slug) -> 'tags' ? 'equipment' from t), 'the category adds its followable topic');
select is(jsonb_array_length(public.insights_search('farm equip', null, 10)), 1, 'search finds it');
select is(jsonb_array_length(public.insights_search('100%_', null, 10)), 0, 'search wildcards are literal');
select throws_ok($$ select public.stats_record((select id from t), 'view', 'direct') $$, '42501', null, 'visitors cannot write counters directly');
select throws_ok($$ select count(*) from public.content_stats $$, '42501', null, 'or read them');

reset role;
set local role service_role;
select lives_ok($$ select public.stats_record((select id from t), 'view', 'linkedin'), public.stats_record((select id from t), 'view', 'linkedin') $$, 'the server counts views');
select lives_ok($$ select public.stats_record((select id from t), 'view', 'bogus') $$, 'an unknown source is ignored, not an error');
reset role;
select is((select total from public.content_stats where post_id = (select id from t)), 2, 'two views, one row');

-- A featured business needs recorded consent.
select pg_temp.act('82');
set local role authenticated;
create temp table s on commit drop as select (public.admin_news_save(null, '{"title":"A shop that grew","summary":"A story about one business.","body":"Told with the owner.","category":"stories"}', null) ->> 'id')::uuid id;
select throws_ok($$ select public.admin_news_set_status((select id from s), 'published', null, 1) $$, 'PT422', null, 'no consent, no story');
select lives_ok($$ select public.admin_insight_save((select id from s), '{"business_slug":"a-shop","consent_confirmed":true}') $$, 'consent recorded');
select lives_ok($$ select public.admin_news_set_status((select id from s), 'published', null, 1) $$, 'then it can be published');
select is(jsonb_array_length(public.admin_insight_detail((select id from s)) -> 'history') >= 2, true, 'history records the changes');

select * from finish();
rollback;
