-- Gated articles: a signed-out caller gets only a preview of a gated article, never the full text; members get it all.
-- Runs in one rolled-back transaction with synthetic data only.
begin;
create extension if not exists pgtap;
select plan(14);

create temporary table ids (k text primary key, v uuid);
grant select on ids to anon, authenticated, service_role;
insert into ids values ('reader', gen_random_uuid()), ('gated', gen_random_uuid()), ('open', gen_random_uuid()), ('long', gen_random_uuid());
insert into auth.users (id, email) select v, k || '-51@example.test' from ids where k = 'reader';
insert into public.news_posts (id, title, summary, body, category, status, publish_at)
values
  ((select v from ids where k = 'gated'), 'Gated 51 grant article', 'Synthetic summary text.',
   E'First block of the grant article.\n\n[image:1]\n\nSecond block of the grant article.\n\nThird block mentions zebracrossword51 only here.', 'grants', 'published', now() - interval '1 hour'),
  ((select v from ids where k = 'open'), 'Open 51 news article', 'Synthetic summary text.',
   E'First block.\n\nSecond block.\n\nThird block mentions zebracrossword51 too.', 'news', 'published', now() - interval '1 hour'),
  ((select v from ids where k = 'long'), 'Long 51 training article', 'Synthetic summary text.',
   repeat('word ', 300) || E'\n\nSecond block.', 'training', 'published', now() - interval '1 hour');

-- The list of gated categories.
select ok(private.news_gated('grants') and private.news_gated('trade_fairs') and private.news_gated('ai_digital'), 'entrepreneurship categories are gated');
select ok(not private.news_gated('news') and not private.news_gated('policy') and not private.news_gated('community') and not private.news_gated('stories'), 'news, policy, community and stories are public');

set local role anon;
select is(public.insight_get((select v::text from ids where k = 'gated')) ->> 'body',
  E'First block of the grant article.\n\nSecond block of the grant article.', 'a visitor gets the first two text blocks of a gated article, pictures skipped');
select is(public.insight_get((select v::text from ids where k = 'gated')) ->> 'gated', 'true', 'and it is flagged as gated');
select ok(position('zebracrossword51' in public.insight_get((select v::text from ids where k = 'gated'))::text) = 0, 'the rest of the text is nowhere in the answer');
select ok(char_length(public.insight_get((select v::text from ids where k = 'long')) ->> 'body') <= 601, 'a long preview is capped at 600 characters');
select ok(public.insight_get((select v::text from ids where k = 'long')) ->> 'body' like '%word…', 'and cut at a word boundary');
select ok(position('zebracrossword51' in public.insight_get((select v::text from ids where k = 'open')) ->> 'body') > 0, 'a public article stays complete for a visitor');
select is(public.insight_get((select v::text from ids where k = 'open')) ->> 'gated', 'false', 'and is not flagged');
select is((select count(*)::int from jsonb_array_elements(public.insights_search('zebracrossword51', null, 30)) e where e ->> 'category' = 'grants'), 0,
  'a visitor cannot find a gated article by words only in its full text');
select is((select count(*)::int from jsonb_array_elements(public.insights_search('zebracrossword51', null, 30)) e where e ->> 'category' = 'news'), 1,
  'a public article is still found by its text');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', (select v from ids where k = 'reader'), 'role', 'authenticated', 'aal', 'aal1')::text, true);
set local role authenticated;
select ok(position('zebracrossword51' in public.insight_get((select v::text from ids where k = 'gated')) ->> 'body') > 0, 'a member reads the full gated article');
select is(public.insight_get((select v::text from ids where k = 'gated')) ->> 'gated', 'false', 'and it is not flagged');
select is((select count(*)::int from jsonb_array_elements(public.insights_search('zebracrossword51', null, 30)) e where e ->> 'category' = 'grants'), 1,
  'a member finds the gated article by its full text');
reset role;

select * from finish();
rollback;
