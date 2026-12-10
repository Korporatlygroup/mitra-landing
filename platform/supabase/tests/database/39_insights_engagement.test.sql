begin;
create extension if not exists pgtap;
select plan(23);

create temporary table ids (k text primary key, v uuid);
grant select on ids to anon, authenticated, service_role;
insert into ids values ('editor', gen_random_uuid()), ('pub', gen_random_uuid()), ('reader', gen_random_uuid()), ('draft', gen_random_uuid()), ('live', gen_random_uuid());
insert into auth.users (id, email) select v, k || '-39@example.test' from ids where k in ('editor', 'pub', 'reader');
insert into public.organisations (id, name, type) values ('00000000-0000-0000-0000-000000000039', 'INOK staff 39', 'mitra') on conflict do nothing;
insert into public.memberships (org_id, user_id, role, status)
select (select id from public.organisations where type = 'mitra' limit 1), v, case k when 'editor' then 'admin_editor' else 'admin_content' end::member_role, 'active'
from ids where k in ('editor', 'pub');
insert into public.news_posts (id, title, summary, body, category, status, publish_at, deadline_on)
select v, 'Article 39 ' || k, 'Synthetic summary text.', 'Synthetic body text.', 'trade_fairs',
  case k when 'live' then 'published' else 'draft' end, now() - interval '1 hour', current_date + 2
from ids where k in ('draft', 'live');

create function pg_temp.act(p text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select v from ids where k = p), 'role', 'authenticated', 'aal', 'aal2')::text, true);
$$;

set local role anon;
select throws_ok($$ select public.insight_extra((select v from ids where k = 'draft')) $$, 'PT404', 'not_found', 'a visitor cannot read a draft''s details');
select ok(public.insight_extra((select v from ids where k = 'live')) ? 'media', 'a visitor reads a published article''s details');
select is(jsonb_array_length(public.insights_upcoming(null, 10)) >= 1, true, 'dated published items are listed as coming up');
select throws_ok($$ select public.news_mark((select v from ids where k = 'live'), '{"useful": true}') $$, '42501', null, 'a visitor cannot mark');
select throws_ok($$ select * from public.news_marks $$, '42501', null, 'a visitor cannot read marks');
reset role;

select pg_temp.act('reader');
set local role authenticated;
select lives_ok($$ select public.news_mark((select v from ids where k = 'live'), '{"remind": true, "useful": false}') $$, 'a reader sets a reminder and an answer');
select is(public.insight_extra((select v from ids where k = 'live')) #>> '{mark,remind}', 'true', 'and reads it back');
select throws_ok($$ select public.news_mark((select v from ids where k = 'draft'), '{"useful": true}') $$, 'PT404', 'not_found', 'a draft cannot be marked');
select lives_ok($$ select public.news_report((select v from ids where k = 'live'), 'outdated', 'The date has moved.') $$, 'a reader reports a mistake');
select throws_ok($$ select public.admin_news_media_add((select v from ids where k = 'live'), '{}') $$, 'PT404', 'not_found', 'a reader cannot add media');
select is((select count(*)::int from public.news_reports), 0, 'a reader cannot read reports');
reset role;

select pg_temp.act('editor');
set local role authenticated;
select lives_ok($$ select public.admin_news_media_add((select v from ids where k = 'draft'), jsonb_build_object('kind', 'image', 'path', gen_random_uuid()::text || '.webp', 'alt', 'A stall')) $$, 'an editor adds a picture to a draft');
select throws_ok($$ select public.admin_news_media_add((select v from ids where k = 'draft'), jsonb_build_object('kind', 'image', 'path', gen_random_uuid()::text || '.webp')) $$, 'PT422', 'invalid_data', 'a picture needs a description');
select throws_ok($$ select public.admin_news_media_add((select v from ids where k = 'live'), jsonb_build_object('kind', 'image', 'path', gen_random_uuid()::text || '.webp', 'alt', 'A stall')) $$, 'PT403', 'forbidden', 'an editor cannot change a published article''s media');
select throws_ok($$ select public.admin_insight_extra_save((select v from ids where k = 'live'), '{"event_venue": "Elsewhere"}') $$, 'PT403', 'forbidden', 'or its event details');
select is(jsonb_array_length(public.admin_news_feedback((select v from ids where k = 'live')) -> 'reports'), 1, 'editors see the report');
reset role;

select pg_temp.act('pub');
set local role authenticated;
select throws_ok($$ select public.admin_insight_extra_save((select v from ids where k = 'live'), '{"event_ends_on": "2030-01-01"}') $$, 'PT422', 'invalid_data', 'an end date needs a start date');
reset role;

select set_config('request.jwt.claims', '{"role": "service_role"}', true);
set local role service_role;
select is(public.news_send_reminders(), 1, 'a due reminder becomes a notice');
select is(public.news_send_reminders(), 0, 'only once');
reset role;
select is((select count(*)::int from private.notification_email_queue q join public.notifications n on n.id = q.notification_id where n.kind = 'news_reminder'), 0, 'and it never joins the email queue');

-- A moved date reminds again.
update public.news_posts set deadline_on = current_date + 1 where id = (select v from ids where k = 'live');
set local role service_role;
select is(public.news_send_reminders(), 1, 'a moved date re-arms the reminder');
reset role;

-- A published article can become a business story once consent is recorded in the same save.
select pg_temp.act('pub');
set local role authenticated;
select throws_ok($$ select public.admin_news_save((select v from ids where k = 'live'),
  jsonb_build_object('title', 'Article 39 live', 'summary', 'Synthetic summary text.', 'body', 'Synthetic body text.', 'category', 'stories'),
  (select (public.admin_news_get((select v from ids where k = 'live')) ->> 'version')::int)) $$, 'PT422', 'business_consent_required', 'a story needs consent');
select lives_ok($$ select public.admin_news_save((select v from ids where k = 'live'),
  jsonb_build_object('title', 'Article 39 live', 'summary', 'Synthetic summary text.', 'body', 'Synthetic body text.', 'category', 'stories', 'consent_confirmed', true),
  (select (public.admin_news_get((select v from ids where k = 'live')) ->> 'version')::int)) $$, 'and saves with it');
reset role;

select * from finish();
rollback;
