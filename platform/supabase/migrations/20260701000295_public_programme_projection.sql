-- Public SEO projection for approved government programmes.
-- Only non-personal, informational fields are exposed. Rules, evidence, review
-- notes, documents, profile data and internal source state remain private.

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
    case when jsonb_typeof(v.data -> 'benefits') = 'array' then v.data -> 'benefits' else '[]'::jsonb end,
    case when p.application_status in ('open', 'upcoming')
      and (p.last_checked_at is null or p.last_checked_at < now() - make_interval(hours => s.freshness_hours))
      then 'unknown' else p.application_status end,
    p.opens_on, p.closes_on,
    case when v.data ->> 'info_url' ~ '^https://[^[:space:]]+$' then v.data ->> 'info_url' end,
    case when v.data ->> 'application_url' ~ '^https://[^[:space:]]+$' then v.data ->> 'application_url' end,
    p.last_verified_at, greatest(p.created_at, v.updated_at)
  from public.gov_programmes p
  join public.gov_programme_versions v on v.id = p.current_version_id
  join public.gov_agencies a on a.id = p.agency_id
  join public.gov_sources s on s.id = p.source_id
  where p.publication_state = 'published';
$$;

create or replace function public.gov_public_programme(p_slug text)
returns table (id uuid, slug text, name text, description text, agency_name text, agency_domain text,
  category text, funding_type text, beneficiary_type text, sectors jsonb, states jsonb, benefits jsonb,
  application_status text, opens_on date, closes_on date, official_info_url text,
  official_application_url text, last_verified_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select * from private.gov_public_programme_rows() where slug = p_slug;
$$;

create or replace function public.gov_list_public_programmes(p_limit integer default 100, p_offset integer default 0)
returns table (id uuid, slug text, name text, description text, agency_name text, agency_domain text,
  category text, funding_type text, beneficiary_type text, sectors jsonb, states jsonb, benefits jsonb,
  application_status text, opens_on date, closes_on date, official_info_url text,
  official_application_url text, last_verified_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select * from private.gov_public_programme_rows() order by name
  limit greatest(1, least(coalesce(p_limit, 100), 100)) offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function private.gov_public_programme_rows() from public, anon, authenticated;
revoke all on function public.gov_public_programme(text) from public, anon, authenticated;
revoke all on function public.gov_list_public_programmes(integer, integer) from public, anon, authenticated;
grant execute on function public.gov_public_programme(text) to anon, authenticated;
grant execute on function public.gov_list_public_programmes(integer, integer) to anon, authenticated;
