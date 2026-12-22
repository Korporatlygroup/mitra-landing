-- ROLLBACK for 20260701000299_public_opportunity_projection.sql. NOT a migration (kept outside supabase/migrations).
-- The migration only adds four functions and touches no table or data, so rollback is dropping them.
begin;
drop function if exists public.public_programme_funding(text[]);
drop function if exists public.public_get_opportunity(text, text);
drop function if exists public.public_list_opportunities(text, integer);
drop function if exists private.public_opportunity_rows();
-- restore the migration 295 definition of the public programme projection
create or replace function private.gov_public_programme_rows()
returns table (id uuid, slug text, name text, description text, agency_name text, agency_domain text,
  category text, funding_type text, beneficiary_type text, sectors jsonb, states jsonb, benefits jsonb,
  application_status text, opens_on date, closes_on date, official_info_url text,
  official_application_url text, last_verified_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.slug, p.name, nullif(v.data ->> 'description', ''), a.name, a.domain,
    nullif(v.data ->> 'category', ''), nullif(v.data ->> 'funding_type', ''),
    nullif(v.data ->> 'beneficiary_type', ''),
    case when jsonb_typeof(v.data -> 'sectors') = 'array' then v.data -> 'sectors' else '[]'::jsonb end,
    case when jsonb_typeof(v.data -> 'states') = 'array' then v.data -> 'states' else '[]'::jsonb end,
    '[]'::jsonb,
    case when p.application_status in ('open', 'upcoming')
      and (p.last_checked_at is null or p.last_checked_at < now() - make_interval(hours => s.freshness_hours))
      then 'unknown' else p.application_status end,
    p.opens_on, p.closes_on,
    case when v.data ->> 'info_url' ~ '^https://[^[:space:]]+$' then v.data ->> 'info_url' end,
    case when v.data ->> 'application_url' ~ '^https://[^[:space:]]+$' then v.data ->> 'application_url' end,
    p.last_verified_at, v.published_at
  from public.gov_programmes p
  join public.gov_programme_versions v on v.id = p.current_version_id and v.programme_id = p.id
  join public.gov_agencies a on a.id = p.agency_id
  join public.gov_sources s on s.id = p.source_id
  where p.publication_state = 'published';
$$;
commit;
