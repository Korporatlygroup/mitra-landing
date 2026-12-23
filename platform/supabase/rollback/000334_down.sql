-- ROLLBACK for 20260701000334_insight_get_related_covers.sql. NOT a migration (kept outside supabase/migrations).
-- NON-DESTRUCTIVE: it only replaces the function public.insight_get. No table, row, grant, policy or storage object is touched.
-- It restores the body that was live BEFORE 334, never the pre-gating one when 331 is applied:
--   * private.news_gated(text) exists (331 applied): the 331 body (signed-out readers of a gated article get only the preview) without the related cover_path key;
--   * otherwise: the pre-331 body without the related cover_path key.
-- Safe to run twice.
do $migration$
begin
  if to_regprocedure('private.news_gated(text)') is not null then
    execute $fn$
      create or replace function public.insight_get(p_key text) returns jsonb
      language plpgsql stable security definer set search_path = '' as
      $body$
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
      $body$
    $fn$;
  else
    execute $fn$
      create or replace function public.insight_get(p_key text) returns jsonb
      language plpgsql stable security definer set search_path = '' as
      $body$
      declare n public.news_posts;
      begin
        select * into n from public.news_posts where slug = p_key or id::text = p_key limit 1;
        if n.id is null or not private.news_visible(n) then perform private.raise_error('not_found'); end if;
        return jsonb_build_object('id', n.id, 'slug', n.slug, 'title', n.title, 'summary', n.summary, 'body', n.body, 'category', n.category, 'tags', n.tags,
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
      $body$
    $fn$;
  end if;
end
$migration$;
