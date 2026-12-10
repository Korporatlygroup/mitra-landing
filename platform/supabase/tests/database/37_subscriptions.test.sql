-- Subscriptions: consent, frequency limit, unsubscribe, suppression and permissions. One rolled-back transaction, synthetic users.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-4000-8000-000000000371', 'authenticated', 'authenticated', 'Sub.One@example.test', now(), '{}'::jsonb,
  '{"consents":{"terms":"2026-07","privacy":"2026-07"}}'::jsonb, now(), now());

select is(has_function_privilege('authenticated', 'public.email_unsubscribe(uuid)', 'execute'), false, 'a signed-in user cannot call unsubscribe directly');
select is(has_function_privilege('anon', 'public.email_suppress(text,text)', 'execute'), false, 'anonymous cannot suppress addresses');
select is(has_function_privilege('authenticated', 'public.email_recipient(text)', 'execute'), false, 'a signed-in user cannot look up tokens');
select is(has_table_privilege('authenticated', 'public.email_suppressions', 'select'), false, 'suppressions are not readable');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000371","role":"authenticated"}', true);
set local role authenticated;
select is(public.news_get_prefs() ->> 'weekly_email', 'false', 'email is off until the person turns it on');
select lives_ok($$ select public.news_set_prefs('{"weekly_email":true,"equipment":true,"digest_frequency":"fortnightly"}') $$, 'subscribes');
select ok(not (public.news_get_prefs() ? 'unsubscribe_token'), 'the token is not exposed to the browser');
select throws_ok($$ select public.news_set_prefs('{"digest_frequency":"hourly"}') $$, 'PT422', null, 'only weekly or fortnightly');
reset role;

select ok((select email_consent_at is not null from public.news_prefs where user_id = '00000000-0000-4000-8000-000000000371'), 'consent time recorded');
select is(jsonb_array_length(public.news_digest_candidates()), 1, 'a subscriber is a candidate');
insert into public.news_digests (user_id, week_key, claimed_at) values ('00000000-0000-4000-8000-000000000371', '2026-W01', now() - interval '8 days');
select is(jsonb_array_length(public.news_digest_candidates()), 0, 'a fortnightly subscriber emailed 8 days ago waits');
delete from public.news_digests;
select is(public.email_unsubscribe((select unsubscribe_token from public.news_prefs where user_id = '00000000-0000-4000-8000-000000000371')), true, 'one click unsubscribes');
select is(jsonb_array_length(public.news_digest_candidates()), 0, 'no further digests');
select public.email_suppress('sub.one@example.test', 'complained');
select is(public.email_recipient('Sub.One@example.test'), null::uuid, 'a suppressed address gets no recipient token');

select * from finish();
rollback;
