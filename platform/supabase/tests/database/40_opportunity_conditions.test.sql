begin;
select plan(18);

-- Shape of the conditions an article may hold.
select ok(private.news_valid_conditions('{"match":"all","groups":[{"match":"any","rules":[{"field":"chamber","op":"in","value":["fmm"],"quote":"FMM members"}]}]}'), 'a complete condition set is accepted');
select ok(not private.news_valid_conditions('{"match":"all","groups":[]}'), 'no groups is refused');
select ok(not private.news_valid_conditions('{"match":"xor","groups":[{"match":"all","rules":[{"field":"state","op":"in","quote":"q"}]}]}'), 'an unknown combination is refused');
select ok(not private.news_valid_conditions('{"match":"all","groups":[{"match":"all","rules":[{"field":"shoe_size","op":"in","quote":"q"}]}]}'), 'an unknown field is refused');
select ok(not private.news_valid_conditions('{"match":"all","groups":[{"match":"all","rules":[{"field":"state","op":"in"}]}]}'), 'a condition without the provider wording is refused');

-- Only the server may read business facts or record announcements.
select ok(not has_function_privilege('anon', 'public.opportunity_audience()', 'execute'), 'anon cannot read business facts');
select ok(not has_function_privilege('authenticated', 'public.opportunity_audience()', 'execute'), 'a signed-in person cannot read business facts');
select ok(not has_function_privilege('authenticated', 'public.opportunity_pending()', 'execute'), 'a signed-in person cannot list pending announcements');
select ok(not has_function_privilege('authenticated', 'public.opportunity_record(uuid, uuid[], integer, integer, integer)', 'execute'), 'a signed-in person cannot create notices');
select ok(has_function_privilege('service_role', 'public.opportunity_record(uuid, uuid[], integer, integer, integer)', 'execute'), 'the server can');
select ok(has_function_privilege('anon', 'public.news_conditions(uuid[])', 'execute'), 'published conditions are public');
select ok(not has_table_privilege('authenticated', 'public.news_distributions', 'select'), 'announcement counts are not readable directly');

-- An announcement happens once, makes in-app notices and queues no email.
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-000000040001', 'p40@example.test', now());
insert into public.news_posts (id, title, summary, body, category, status, publish_at, notify_matches)
values ('00000000-0000-4000-8000-000000040101', 'Synthetic 40', 'Synthetic summary text.', 'Synthetic body text.', 'grants', 'published', now() - interval '1 minute', true),
       ('00000000-0000-4000-8000-000000040102', 'Synthetic 40 draft', 'Synthetic summary text.', 'Synthetic body text.', 'grants', 'draft', null, true);
select is(public.opportunity_record('00000000-0000-4000-8000-000000040101', array['00000000-0000-4000-8000-000000040001']::uuid[], 1, 0, 0), 1, 'one notice for the matched member');
select is(public.opportunity_record('00000000-0000-4000-8000-000000040101', array['00000000-0000-4000-8000-000000040001']::uuid[], 1, 0, 0), 0, 'a second run adds nothing');
select is(public.opportunity_record('00000000-0000-4000-8000-000000040102', array['00000000-0000-4000-8000-000000040001']::uuid[], 1, 0, 0), 0, 'a draft is never announced');
select is((select count(*)::int from private.notification_email_queue q join public.notifications n on n.id = q.notification_id where n.user_id = '00000000-0000-4000-8000-000000040001'), 0, 'no email is queued');
select ok(not (public.news_conditions(array['00000000-0000-4000-8000-000000040102']::uuid[]) ? '00000000-0000-4000-8000-000000040102'), 'a draft exposes no conditions');
select throws_ok($$update public.news_posts set conditions = '{"match":"all"}' where id = '00000000-0000-4000-8000-000000040101'$$, '23514', null, 'malformed conditions cannot be stored');

select * from finish();
rollback;
