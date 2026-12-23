-- Gated articles: entrepreneurship articles show a preview to signed-out visitors; the full text needs an account.
-- The database enforces it (the anon key is public, so hiding text only in the page would not protect it).
-- Additive: the function signatures do not change, so the previous application version keeps working.

-- THE list of gated categories. To gate or ungate a category, change this one line (in a new migration).
-- 'stories' is public until the owner confirms.
create or replace function private.news_gated(p_category text) returns boolean
language sql immutable set search_path = '' as
$$ select p_category = any (array['grants', 'financing', 'equipment', 'deadlines', 'training', 'trade_fairs', 'guides', 'export', 'sourcing', 'ai_digital']) $$;
revoke all on function private.news_gated(text) from public, anon, authenticated, service_role;

-- The preview: the first two text blocks (picture placeholders skipped), at most 600 characters, cut at a word boundary.
create or replace function private.news_preview(p_body text) returns text
language plpgsql immutable set search_path = '' as
$$
declare v text;
begin
  select string_agg(b, E'\n\n' order by i) into v
  from (select b, i from unnest(regexp_split_to_array(replace(coalesce(p_body, ''), E'\r', ''), E'\n{2,}')) with ordinality as t(b, i)
        where btrim(b) <> '' and btrim(b) !~ '^\[image:\d{1,2}\]$' order by i limit 2) x;
  v := coalesce(v, '');
  if char_length(v) > 600 then
    v := left(v, 600);
    v := coalesce(nullif(regexp_replace(v, '\s+\S*$', ''), ''), v) || '…';
  end if;
  return v;
end;
$$;
revoke all on function private.news_preview(text) from public, anon, authenticated, service_role;

-- insight_get: unchanged, except a signed-out caller of a gated article gets the preview as "body" and "gated": true.
create or replace function public.insight_get(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare
  n public.news_posts;
  v_gated boolean;
begin
  select * into n from public.news_posts where slug = p_key or id::text = p_key limit 1;
  if n.id is null or not private.news_visible(n) then perform private.raise_error('not_found'); end if;
  v_gated := auth.uid() is null and private.news_gated(n.category);
  return jsonb_build_object('id', n.id, 'slug', n.slug, 'title', n.title, 'summary', n.summary,
    'body', case when v_gated then private.news_preview(n.body) else n.body end, 'gated', v_gated,
    'category', n.category, 'tags', n.tags,
    'sectors', n.sectors, 'states', n.states, 'markets', n.markets, 'keywords', n.keywords, 'language', n.language, 'deadline_on', n.deadline_on,
    'source_url', n.source_url, 'publisher', n.publisher, 'source_published_on', n.source_published_on, 'retrieved_on', n.retrieved_on,
    'published_at', coalesce(n.publish_at, n.created_at), 'updated_at', n.updated_at, 'cover_path', n.cover_path, 'social_summary', n.social_summary,
    'business_slug', case when n.consent_confirmed then n.business_slug end,
    'saved', auth.uid() is not null and exists (select 1 from public.news_saved s where s.post_id = n.id and s.user_id = auth.uid()),
    'programmes', coalesce((select jsonb_agg(g.slug order by g.name) from public.news_programmes l join public.gov_programmes g on g.id = l.programme_id
      where l.post_id = n.id and g.publication_state = 'published'), '[]'::jsonb),
    'related', coalesce((select jsonb_agg(jsonb_build_object('slug', r.slug, 'title', r.title, 'category', r.category) order by r.score desc, r.at desc)
      from (select o.slug, o.title, o.category, coalesce(o.publish_at, o.created_at) at,
              (o.category = n.category)::int * 2 + (o.tags && n.tags)::int + (o.sectors && n.sectors)::int score
            from public.news_posts o where o.id <> n.id and o.language = n.language and private.news_visible(o)
              and (o.category = n.category or o.tags && n.tags or o.sectors && n.sectors)
            order by score desc, at desc limit 4) r), '[]'::jsonb));
end;
$$;

-- insights_search: unchanged, except a signed-out caller does not match words found only in a gated article's full text.
create or replace function public.insights_search(p_query text, p_language text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare
  v_q text := btrim(coalesce(p_query, ''));
  v_anon boolean := auth.uid() is null;
begin
  if char_length(v_q) not between 2 and 80 then return '[]'::jsonb; end if;
  v_q := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'slug', x.slug, 'title', x.title, 'summary', x.summary, 'category', x.category, 'tags', x.tags,
      'sectors', x.sectors, 'states', x.states, 'markets', x.markets, 'featured', x.featured, 'cover_path', x.cover_path, 'language', x.language, 'deadline_on', x.deadline_on,
      'publisher', x.publisher, 'published_at', x.at,
      'programmes', coalesce((select jsonb_agg(g.slug) from public.news_programmes l join public.gov_programmes g on g.id = l.programme_id where l.post_id = x.id and g.publication_state = 'published'), '[]'::jsonb),
      'saved', auth.uid() is not null and exists (select 1 from public.news_saved s where s.post_id = x.id and s.user_id = auth.uid())) order by x.at desc)
    from (select n.*, coalesce(n.publish_at, n.created_at) at from public.news_posts n
          where private.news_visible(n) and (p_language is null or n.language = p_language)
            and (n.title ilike v_q or n.summary ilike v_q or array_to_string(n.keywords, ' ') ilike v_q
                 or (case when v_anon and private.news_gated(n.category) then private.news_preview(n.body) else n.body end) ilike v_q)
          order by coalesce(n.publish_at, n.created_at) desc limit least(greatest(coalesce(p_limit, 20), 1), 30)) x), '[]'::jsonb);
end;
$$;
