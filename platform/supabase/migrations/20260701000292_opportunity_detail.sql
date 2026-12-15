-- Published opportunity details expose only editorial fields and official sources.
create or replace function public.list_reviewed_opportunities(p_kind text default null, p_query text default null, p_within_days integer default null)
returns table(kind text, external_id text, title text, provider text, summary text,
  country text, area text, starts_on date, ends_on date, closes_at timestamptz, sectors text[], venue text, calendar_state text, published_on date)
language sql security definer set search_path = '' stable as $$
  select r.kind, r.external_id,
    coalesce(r.payload->>'official_name',r.payload->>'title'),
    coalesce(r.payload->>'agency',r.payload->>'issuer',r.payload->>'provider',r.payload->>'publisher'),
    coalesce(r.payload->>'description',r.payload->>'business_use',r.payload->>'summary',r.payload->>'requirements'),
    r.payload->>'country',r.payload->>'area',
    case when r.kind='event' then (r.payload->>'start_date')::date else null end,
    case when r.kind='event' then (r.payload->>'end_date')::date else null end,
    case when r.kind='tender' then (r.payload->>'closes_at')::timestamptz else null end,
    array(select jsonb_array_elements_text(case when jsonb_typeof(r.payload->'sectors')='array' then r.payload->'sectors' else '[]'::jsonb end)),
    case when r.kind='event' then r.payload->>'venue' else null end,
    case when r.kind='event' then r.payload->>'calendar_state' else null end,
    case when r.kind='announcement' then (r.payload->>'publication_date')::date else null end
  from public.opportunity_research r
  where auth.uid() is not null and r.disposition='published' and r.review_until > now()
    and r.kind in ('event','tender','resource','announcement')
    and (p_kind is null or r.kind=p_kind)
    and (p_query is null or concat_ws(' ',r.payload->>'title',r.payload->>'issuer',r.payload->>'provider',r.payload->>'business_use',r.payload->>'summary',r.payload->>'requirements')
      ilike '%' || left(p_query,80) || '%')
    and (r.kind <> 'tender' or (r.payload->>'closes_at')::timestamptz > now())
    and (p_within_days is null or (r.kind='tender' and (r.payload->>'closes_at')::timestamptz <= now() + make_interval(days => least(greatest(p_within_days,1),90))))
    and (r.kind <> 'event' or (r.payload->>'end_date')::date >= current_date)
  order by case when r.kind='event' then (r.payload->>'start_date')::date end nulls last, r.external_id
  limit 200
$$;

create function public.get_reviewed_opportunity_detail(p_kind text, p_id text) returns jsonb
language sql security definer set search_path = '' stable as $$
  select jsonb_build_object(
    'kind',r.kind,'external_id',r.external_id,'title',r.payload->>'title',
    'provider',coalesce(r.payload->>'issuer',r.payload->>'provider',r.payload->>'publisher'),
    'summary',coalesce(r.payload->>'business_use',r.payload->>'summary',r.payload->>'requirements'),
    'requirements',case when r.kind='tender' then r.payload->>'requirements' else null end,
    'country',r.payload->>'country','area',r.payload->>'area','venue',r.payload->>'venue',
    'starts_on',r.payload->>'start_date','ends_on',r.payload->>'end_date',
    'closes_at',r.payload->>'closes_at','published_on',r.payload->>'publication_date',
    'sectors',case when jsonb_typeof(r.payload->'sectors')='array' then r.payload->'sectors' else '[]'::jsonb end,
    'source_url',(
      select s.payload->>'url' from public.opportunity_sources s
      where s.release_id=r.release_id and s.source_id in
        (select jsonb_array_elements_text(case when jsonb_typeof(r.payload->'source_ids')='array' then r.payload->'source_ids' else '[]'::jsonb end))
        and s.payload->>'url' ~ '^https://[^[:space:]/?#]+'
      order by s.source_id limit 1
    )
  )
  from public.opportunity_research r
  where auth.uid() is not null and r.kind=p_kind and r.external_id=p_id
    and r.kind in ('event','tender','resource','announcement')
    and r.disposition='published' and r.review_until > now()
    and (r.kind <> 'event' or (r.payload->>'end_date')::date >= current_date)
    and (r.kind <> 'tender' or (r.payload->>'closes_at')::timestamptz > now())
  limit 1
$$;
revoke all on function public.get_reviewed_opportunity_detail(text,text) from public,anon;
grant execute on function public.get_reviewed_opportunity_detail(text,text) to authenticated;
