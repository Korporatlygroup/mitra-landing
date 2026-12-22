-- Gated articles, part 2: insight_extra gives a signed-out caller no attachments, pictures or video for a gated article.
-- Runs in one rolled-back transaction with synthetic data only.
begin;
create extension if not exists pgtap;
select plan(8);

create temporary table ids (k text primary key, v uuid);
grant select on ids to anon, authenticated, service_role;
insert into ids values ('reader', gen_random_uuid()), ('gated', gen_random_uuid()), ('open', gen_random_uuid());
insert into auth.users (id, email) select v, k || '-53@example.test' from ids where k = 'reader';
insert into public.news_posts (id, title, summary, body, category, status, publish_at, video_id, event_venue)
values
  ((select v from ids where k = 'gated'), 'Gated 53 grant article', 'Synthetic summary text.', 'Synthetic body text.', 'grants', 'published',
   now() - interval '1 hour', 'abcdefghijk', 'Synthetic venue 53'),
  ((select v from ids where k = 'open'), 'Open 53 news article', 'Synthetic summary text.', 'Synthetic body text.', 'news', 'published',
   now() - interval '1 hour', 'abcdefghijk', null);
insert into public.news_media (post_id, kind, path, alt, label, position)
select v, 'image', gen_random_uuid()::text || '.jpg', 'Synthetic picture', null, 1 from ids where k in ('gated', 'open')
union all
select v, 'document', gen_random_uuid()::text || '.pdf', null, 'Synthetic form', 2 from ids where k in ('gated', 'open');

set local role anon;
select is(jsonb_array_length(public.insight_extra((select v from ids where k = 'gated')) -> 'media'), 0, 'a visitor gets no pictures or attachments of a gated article');
select ok(public.insight_extra((select v from ids where k = 'gated')) -> 'video_id' = 'null'::jsonb, 'nor its video');
select is(public.insight_extra((select v from ids where k = 'gated')) ->> 'event_venue', 'Synthetic venue 53', 'the facts shown above the preview stay');
select is(jsonb_array_length(public.insight_extra((select v from ids where k = 'open')) -> 'media'), 2, 'a public article keeps its pictures and attachments');
select is(public.insight_extra((select v from ids where k = 'open')) ->> 'video_id', 'abcdefghijk', 'and its video');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', (select v from ids where k = 'reader'), 'role', 'authenticated', 'aal', 'aal1')::text, true);
set local role authenticated;
select is(jsonb_array_length(public.insight_extra((select v from ids where k = 'gated')) -> 'media'), 2, 'a member gets the gated article''s pictures and attachments');
select is(public.insight_extra((select v from ids where k = 'gated')) ->> 'video_id', 'abcdefghijk', 'and its video');
select is(jsonb_array_length(public.insight_extra((select v from ids where k = 'open')) -> 'media'), 2, 'and a public article is unchanged');
reset role;

select * from finish();
rollback;
