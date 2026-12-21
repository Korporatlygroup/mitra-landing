-- Related articles carry their cover path (for thumbnails) and only published articles are related. Rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(4);

insert into public.news_posts (id, title, summary, body, category, status, publish_at, cover_path) values
  ('00000000-0000-4000-8000-000000032001', 'Cover test main', 'Summary for the test.', 'Body for the test.', 'grants', 'published', now(), null),
  ('00000000-0000-4000-8000-000000032002', 'Cover test related', 'Summary for the test.', 'Body for the test.', 'grants', 'published', now(), '00000000-0000-4000-8000-000000032002-w.webp'),
  ('00000000-0000-4000-8000-000000032003', 'Cover test draft', 'Summary for the test.', 'Body for the test.', 'grants', 'draft', null, '00000000-0000-4000-8000-000000032003-w.webp');

set local role anon;
select is((public.insight_get('00000000-0000-4000-8000-000000032001') -> 'related' -> 0 ->> 'cover_path'), '00000000-0000-4000-8000-000000032002-w.webp', 'a related article carries its cover path');
select ok(jsonb_array_length(public.insight_get('00000000-0000-4000-8000-000000032001') -> 'related') <= 4, 'at most four related articles');
select is((public.insight_get('00000000-0000-4000-8000-000000032001') ->> 'cover_path'), null, 'the article itself is unchanged');
select ok(not (public.insight_get('00000000-0000-4000-8000-000000032001')::text like '%032003%'), 'a draft is never exposed');

select * from finish();
rollback;
