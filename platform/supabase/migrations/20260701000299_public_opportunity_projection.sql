-- Public preview projection for human-reviewed events, tenders, resources and announcements.
-- ADDITIVE. Needs owner approval before release (widens the audience of already-published records from
-- "any signed-in user" to "anyone", for an allow-listed set of fields only).
--
-- Exposed (preview): kind, external_id, title, provider, summary (first 400 characters), country, area,
--   event dates, tender closing time, event venue, announcement date, review date.
-- NOT exposed: requirements, official source URL, approved action links, sectors, reviewer notes, the raw payload,
--   release ids, anything from opportunity_sources / opportunity_actions / opportunity_rules / review events.
-- Same publication rule as migration 292: disposition = 'published' AND review_until in the future, open
-- tenders and events that have not ended only. Identifiers are restricted to URL-safe characters.
-- Rollback: supabase/rollback/000299_down.sql.

create or replace function private.public_opportunity_rows()
returns table(kind text, external_id text, title text, provider text, summary text, country text, area text,
  starts_on date, ends_on date, closes_at timestamptz, venue text, published_on date, reviewed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select distinct on (r.kind, r.external_id)
    r.kind, r.external_id,
    nullif(btrim(coalesce(r.payload->>'title', r.payload->>'official_name')), ''),
    nullif(btrim(coalesce(r.payload->>'issuer', r.payload->>'agency', r.payload->>'provider', r.payload->>'publisher')), ''),
    nullif(btrim(left(coalesce(r.payload->>'business_use', r.payload->>'summary', r.payload->>'description'), 400)), ''),
    nullif(r.payload->>'country', ''), nullif(r.payload->>'area', ''),
    case when r.kind = 'event' then (r.payload->>'start_date')::date end,
    case when r.kind = 'event' then (r.payload->>'end_date')::date end,
    case when r.kind = 'tender' then (r.payload->>'closes_at')::timestamptz end,
    case when r.kind = 'event' then nullif(r.payload->>'venue', '') end,
    case when r.kind = 'announcement' then (r.payload->>'publication_date')::date end,
    r.reviewed_at
  from public.opportunity_research r
  where r.disposition = 'published' and r.review_until > now()
    and r.kind in ('event', 'tender', 'resource', 'announcement')
    and r.external_id ~ '^[A-Za-z0-9._-]{1,160}$'
    and coalesce(r.payload->>'title', r.payload->>'official_name') is not null
    and (r.kind <> 'event' or ((r.payload->>'end_date')::date >= current_date and coalesce(r.payload->>'calendar_state', '') <> 'hold'))
    and (r.kind <> 'tender' or (r.payload->>'closes_at')::timestamptz > now())
  order by r.kind, r.external_id, r.review_until desc
$$;

create or replace function public.public_list_opportunities(p_kind text default null, p_limit integer default 24)
returns table(kind text, external_id text, title text, provider text, summary text, country text, area text,
  starts_on date, ends_on date, closes_at timestamptz, venue text, published_on date, reviewed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select * from private.public_opportunity_rows() o
  where p_kind is null or o.kind = p_kind
  order by case when o.kind = 'event' then o.starts_on end nulls last,
    case when o.kind = 'tender' then o.closes_at end nulls last, o.reviewed_at desc nulls last, o.external_id
  limit greatest(1, least(coalesce(p_limit, 24), 50))
$$;

create or replace function public.public_get_opportunity(p_kind text, p_id text)
returns table(kind text, external_id text, title text, provider text, summary text, country text, area text,
  starts_on date, ends_on date, closes_at timestamptz, venue text, published_on date, reviewed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select * from private.public_opportunity_rows() o where o.kind = p_kind and o.external_id = p_id limit 1
$$;

revoke all on function private.public_opportunity_rows() from public, anon, authenticated;
revoke all on function public.public_list_opportunities(text, integer) from public, anon, authenticated;
revoke all on function public.public_get_opportunity(text, text) from public, anon, authenticated;
grant execute on function public.public_list_opportunities(text, integer) to anon, authenticated;
grant execute on function public.public_get_opportunity(text, text) to anon, authenticated;

-- Published funding amounts for programmes (owner-approved addition). Only a programme that is published AND verified, with the
-- amount stored in MYR, is returned; anything else has no row, so no amount is ever shown for it. Amounts only: no rules, evidence or notes.
create or replace function public.public_programme_funding(p_slugs text[])
returns table(slug text, amount_min numeric, amount_max numeric, currency text)
language sql stable security definer set search_path = '' as $$
  select p.slug, p.amount_min, p.amount_max, p.currency
  from public.gov_programmes p
  where p.slug = any((select coalesce(array_agg(s), '{}') from unnest(p_slugs[1:100]) s)::text[])
    and p.publication_state = 'published' and p.verification_status = 'verified'
    and p.currency = 'MYR' and (p.amount_min is not null or p.amount_max is not null)
$$;
revoke all on function public.public_programme_funding(text[]) from public, anon, authenticated;
grant execute on function public.public_programme_funding(text[]) to anon, authenticated;
