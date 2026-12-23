-- Related articles carry their cover path (for thumbnails) and only published articles are related. Rolled back at the end.
-- Migration 334 replaces insight_get once, so it must not undo the gating of PR 105 (migrations 331/332): when private.news_gated
-- exists, a signed-out reader of a gated article still gets only the preview. When 331 is not applied yet those two checks are skipped.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(6);

insert into public.news_posts (id, title, summary, body, category, status, publish_at, cover_path) values
  ('00000000-0000-4000-8000-000000032001', 'Cover test main', 'Summary for the test.', 'Body for the test.', 'grants', 'published', now(), null),
  ('00000000-0000-4000-8000-000000032002', 'Cover test related', 'Summary for the test.', 'Body for the test.', 'grants', 'published', now(), '00000000-0000-4000-8000-000000032002-w.webp'),
  ('00000000-0000-4000-8000-000000032004', 'Gated test article', 'Summary for the test.', E'First paragraph of the preview.\n\nSecond paragraph of the preview.\n\nTHIRDPARAGRAPHSECRET only for signed-in readers.', 'guides', 'published', now(), null),
  ('00000000-0000-4000-8000-000000032003', 'Cover test draft', 'Summary for the test.', 'Body for the test.', 'grants', 'draft', null, '00000000-0000-4000-8000-000000032003-w.webp');

select set_config('test.gated', (to_regprocedure('private.news_gated(text)') is not null)::text, true);
set local role anon;
select is((public.insight_get('00000000-0000-4000-8000-000000032001') -> 'related' -> 0 ->> 'cover_path'), '00000000-0000-4000-8000-000000032002-w.webp', 'a related article carries its cover path');
select ok(jsonb_array_length(public.insight_get('00000000-0000-4000-8000-000000032001') -> 'related') <= 4, 'at most four related articles');
select is((public.insight_get('00000000-0000-4000-8000-000000032001') ->> 'cover_path'), null, 'the article itself is unchanged');
select ok(not (public.insight_get('00000000-0000-4000-8000-000000032001')::text like '%032003%'), 'a draft is never exposed');

select case when current_setting('test.gated') = 'false' then skip('news gating (migration 331) is not applied yet', 2)
  else is((public.insight_get('00000000-0000-4000-8000-000000032004') ->> 'gated')::boolean, true, 'a signed-out reader of a gated article is marked gated') end;
select case when current_setting('test.gated') = 'false' then ''
  else ok(position('THIRDPARAGRAPHSECRET' in (public.insight_get('00000000-0000-4000-8000-000000032004') ->> 'body')) = 0, 'a signed-out reader gets only the preview, not the full text') end;

select * from finish();
rollback;
