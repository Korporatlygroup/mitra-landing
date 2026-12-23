-- ROLLBACK for 20260701000332_anon_insight_extra.sql. NOT a migration (kept outside supabase/migrations so it is never applied automatically).
-- Restores insight_extra exactly as it was in 000245. Roll back 000332 before 000331.
begin;
create or replace function public.insight_extra(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare n public.news_posts;
begin
  select * into n from public.news_posts where id = p_id;
  -- Staff may look at a draft (the preview); everyone else only at what is public.
  if n.id is null or not (private.news_visible(n) or private.has_platform_permission('content:edit')) then perform private.raise_error('not_found'); end if;
  return jsonb_build_object('cover_alt', n.cover_alt, 'cover_caption', n.cover_caption, 'cover_credit', n.cover_credit, 'video_id', n.video_id,
    'event_starts_on', n.event_starts_on, 'event_ends_on', n.event_ends_on, 'event_venue', n.event_venue, 'event_organiser', n.event_organiser,
    'event_fee', n.event_fee, 'event_url', n.event_url,
    'media', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'path', m.path, 'alt', m.alt, 'caption', m.caption,
      'credit', m.credit, 'label', m.label) order by m.position) from public.news_media m where m.post_id = n.id), '[]'::jsonb),
    'mark', (select jsonb_build_object('useful', k.useful, 'remind', k.remind, 'checked', to_jsonb(k.checked)) from public.news_marks k
      where k.post_id = n.id and k.user_id = auth.uid()));
end;
$$;
commit;
