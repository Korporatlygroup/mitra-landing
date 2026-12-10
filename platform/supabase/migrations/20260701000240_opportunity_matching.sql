-- Opportunity matching: business growth interests and target markets on the private assistance profile, and structured
-- purpose / type / market tags on published opportunities. Additive: new nullable or defaulted columns, new optional keys in
-- the immutable version data, and the same functions re-declared to carry them. No row is published, changed or removed.
--
-- Rollback: the previous application ignores the new columns and the extra `attrs` column; no data migration is needed.

alter table public.gov_assistance_profiles drop constraint gov_assistance_profiles_community_check;
alter table public.gov_assistance_profiles add constraint gov_assistance_profiles_community_check check (community in ('indian', 'bumiputera', 'other', 'prefer_not'));
alter table public.gov_assistance_profiles
  add column interests text[] not null default '{}' check (cardinality(interests) <= 20 and interests <@ array['equipment', 'machinery', 'working_capital', 'expansion', 'renovation', 'digitalisation', 'marketing', 'ai_adoption', 'training', 'export', 'import_sourcing', 'grants', 'financing', 'events']::text[]),
  add column funding_amount integer check (funding_amount between 0 and 100000000),
  add column industries text[] not null default '{}' check (cardinality(industries) <= 3),
  add column target_markets text[] not null default '{}' check (cardinality(target_markets) <= 16 and target_markets <@ array['MY', 'IN', 'SG', 'ID', 'TH', 'VN', 'BN', 'CN', 'JP', 'KR', 'AE', 'SA', 'LK', 'GB', 'AU', 'US']::text[]),
  add column year_established integer check (year_established between 1900 and 2100),
  add column incorporated_on date,
  add column state_of_incorporation text check (char_length(state_of_incorporation) <= 40),
  add column sells_online boolean,
  add column online_platforms text check (char_length(online_platforms) <= 200),
  add column memberships_note text check (char_length(memberships_note) <= 200),
  add column halal text check (halal in ('certified', 'applying', 'not_certified', 'not_applicable')),
  add column paid_up_capital integer check (paid_up_capital between 0 and 2000000000),
  add column annual_turnover integer check (annual_turnover between 0 and 2000000000),
  add column country_of_incorporation text check (country_of_incorporation ~ '^[A-Z]{2}$');

create or replace function public.gov_save_profile(p_org uuid, p_data jsonb, p_expected_version integer) returns integer
language plpgsql security definer set search_path = '' as
$$
declare cur public.gov_assistance_profiles; v_needs text[]; v_new integer; r public.gov_assistance_profiles;
begin
  perform private.assert_assist_org(p_org);
  if jsonb_typeof(p_data) <> 'object' then perform private.raise_error('invalid', 'invalid_data'); end if;
  if jsonb_typeof(coalesce(p_data -> 'needs', '[]'::jsonb)) <> 'array' then perform private.raise_error('invalid', 'invalid_data'); end if;
  perform pg_advisory_xact_lock(hashtextextended('gov_profile:' || p_org::text, 0)); -- serialises the first save (no row to lock yet)
  select * into cur from public.gov_assistance_profiles where org_id = p_org for update;
  if coalesce(cur.version, 0) <> p_expected_version then perform private.raise_error('conflict', 'stale_version'); end if;
  v_needs := coalesce((select array_agg(distinct x) from jsonb_array_elements_text(coalesce(p_data -> 'needs', '[]'::jsonb)) x), '{}');
  begin
    -- Fields that are absent from the request keep their stored value; an empty string or empty list clears them.
    r := jsonb_populate_record(cur, (select coalesce(jsonb_object_agg(k, case when p_data -> k = to_jsonb(''::text) then 'null'::jsonb else p_data -> k end), '{}'::jsonb)
      from unnest(array['interests', 'funding_amount', 'industries', 'target_markets', 'year_established', 'sells_online', 'online_platforms', 'memberships_note', 'halal', 'paid_up_capital', 'annual_turnover', 'country_of_incorporation', 'incorporated_on', 'state_of_incorporation']) k where p_data ? k));
    insert into public.gov_assistance_profiles as t (org_id, needs, business_size, employees, years_operating, registration, sector, state,
      community, citizenship, owner_age, updated_by, interests, funding_amount, industries, target_markets, year_established, sells_online, online_platforms, memberships_note, halal, paid_up_capital, annual_turnover, country_of_incorporation, incorporated_on, state_of_incorporation)
    values (p_org, v_needs, nullif(p_data ->> 'business_size', ''), (nullif(p_data ->> 'employees', ''))::int,
      (nullif(p_data ->> 'years_operating', ''))::int, nullif(p_data ->> 'registration', ''), nullif(left(p_data ->> 'sector', 80), ''),
      nullif(left(p_data ->> 'state', 60), ''), nullif(p_data ->> 'community', ''), nullif(p_data ->> 'citizenship', ''),
      (nullif(p_data ->> 'owner_age', ''))::int, auth.uid(), coalesce(r.interests, '{}'), r.funding_amount, coalesce(r.industries, '{}'), coalesce(r.target_markets, '{}'), r.year_established, r.sells_online, r.online_platforms, r.memberships_note, r.halal, r.paid_up_capital, r.annual_turnover, r.country_of_incorporation, r.incorporated_on, r.state_of_incorporation)
    on conflict (org_id) do update set needs = excluded.needs, business_size = excluded.business_size, employees = excluded.employees,
      years_operating = excluded.years_operating, registration = excluded.registration, sector = excluded.sector, state = excluded.state,
      community = excluded.community, citizenship = excluded.citizenship, owner_age = excluded.owner_age,
      interests = excluded.interests, funding_amount = excluded.funding_amount, industries = excluded.industries, target_markets = excluded.target_markets, year_established = excluded.year_established, sells_online = excluded.sells_online, online_platforms = excluded.online_platforms, memberships_note = excluded.memberships_note, halal = excluded.halal, paid_up_capital = excluded.paid_up_capital, annual_turnover = excluded.annual_turnover, country_of_incorporation = excluded.country_of_incorporation, incorporated_on = excluded.incorporated_on, state_of_incorporation = excluded.state_of_incorporation,
      version = t.version + 1, updated_by = auth.uid(), updated_at = now()
    returning version into v_new;
  exception when check_violation or invalid_text_representation or numeric_value_out_of_range then
    perform private.raise_error('invalid', 'invalid_data');
  end;
  return v_new;
end;
$$;
create or replace function private.gov_valid_rule(p_rule jsonb) returns boolean
language sql immutable set search_path = '' as
$$ select jsonb_typeof(p_rule) = 'object'
   and (p_rule ->> 'field') in ('business_size', 'sector', 'state', 'registration', 'employees_min', 'employees_max',
        'years_operating_min', 'years_operating_max', 'paid_up_capital_min', 'annual_turnover_max', 'halal', 'citizenship', 'community', 'age_min', 'age_max', 'note')
   and (p_rule ->> 'op') in ('eq', 'in', 'gte', 'lte', 'note')
   and char_length(coalesce(p_rule ->> 'quote', '')) between 1 and 600 $$;
create or replace function private.gov_canonical(p_c jsonb) returns jsonb
language sql immutable set search_path = '' as
$$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from (
    select k, case when k = 'rules'
        then (select coalesce(jsonb_agg(x order by x::text), '[]'::jsonb) from jsonb_array_elements(p_c -> 'rules') x)
        else p_c -> k end as v
    from unnest(array['name', 'description', 'funding_type', 'amount_min', 'amount_max', 'currency', 'application_channel',
      'application_url', 'info_url', 'opens_on', 'closes_on', 'application_status', 'documents', 'terms', 'rules', 'review_notes', 'extraction_status',
      'category', 'beneficiary_type', 'sectors', 'states', 'opportunity_type', 'funding_purposes', 'target_markets', 'event_location', 'provider_country', 'eligible_countries', 'repayment_required', 'financing_rate', 'fees', 'published_on', 'focus', 'restricted_to', 'is_guarantee']) k
    where p_c ? k and jsonb_typeof(p_c -> k) <> 'null'
  ) t
$$;
create or replace function private.gov_candidate_problem(p_c jsonb) returns text
language plpgsql immutable set search_path = '' as
$$
declare r jsonb; k text;
begin
  if jsonb_typeof(p_c) is distinct from 'object' then return 'not_object'; end if;
  if char_length(coalesce(p_c ->> 'name', '')) not between 3 and 200 then return 'name'; end if;
  if char_length(coalesce(p_c ->> 'info_url', '')) = 0 or (p_c ->> 'info_url') !~ '^https://' then return 'info_url'; end if;
  if (p_c ->> 'funding_type') is not null and (p_c ->> 'funding_type') not in ('grant', 'financing', 'subsidy', 'training', 'other') then return 'funding_type'; end if;
  if (p_c ->> 'application_status') is not null and (p_c ->> 'application_status') not in ('open', 'closed', 'upcoming', 'unknown') then return 'application_status'; end if;
  if (p_c ->> 'application_channel') is not null and (p_c ->> 'application_channel') not in ('online', 'branch', 'form', 'enquiry', 'unknown') then return 'application_channel'; end if;
  if (p_c ->> 'application_url') is not null and (p_c ->> 'application_url') !~ '^https://' then return 'application_url'; end if;
  if (p_c ->> 'currency') is not null and (p_c ->> 'currency') <> 'MYR' then return 'currency'; end if;
  if (p_c ->> 'amount_min') is not null and (p_c ->> 'amount_min') !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' then return 'amount_min'; end if;
  if (p_c ->> 'amount_max') is not null and (p_c ->> 'amount_max') !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' then return 'amount_max'; end if;
  if (p_c ->> 'amount_min') is not null and (p_c ->> 'amount_max') is not null
     and (p_c ->> 'amount_min')::numeric > (p_c ->> 'amount_max')::numeric then return 'amount_range'; end if;
  if ((p_c ->> 'amount_min') is not null or (p_c ->> 'amount_max') is not null) and (p_c ->> 'currency') is null then return 'currency_missing'; end if;
  if (p_c ->> 'opens_on') is not null and not private.gov_is_date(p_c ->> 'opens_on') then return 'opens_on'; end if;
  if (p_c ->> 'closes_on') is not null and not private.gov_is_date(p_c ->> 'closes_on') then return 'closes_on'; end if;
  if (p_c ->> 'opens_on') is not null and (p_c ->> 'closes_on') is not null
     and (p_c ->> 'opens_on')::date > (p_c ->> 'closes_on')::date then return 'dates_contradict'; end if;
  if jsonb_typeof(coalesce(p_c -> 'rules', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_c -> 'rules', '[]'::jsonb)) > 40 then return 'rules'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_c -> 'rules', '[]'::jsonb)) loop
    if not private.gov_valid_rule(r) then return 'rule'; end if;
  end loop;
  if char_length(coalesce(p_c ->> 'description', '')) > 4000 then return 'description'; end if;
  if jsonb_typeof(coalesce(p_c -> 'terms', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_c -> 'terms', '[]'::jsonb)) > 15 then return 'terms'; end if;
  if jsonb_typeof(coalesce(p_c -> 'review_notes', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_c -> 'review_notes', '[]'::jsonb)) > 5 then return 'review_notes'; end if;
  if (p_c ->> 'category') is not null and (p_c ->> 'category') not in ('grants_funding', 'business_financing', 'training', 'advisory', 'entrepreneurship', 'digital', 'other') then return 'category'; end if;
  if (p_c ->> 'beneficiary_type') is not null and (p_c ->> 'beneficiary_type') not in ('entrepreneur', 'organisation', 'both') then return 'beneficiary_type'; end if;
  if (p_c ->> 'opportunity_type') is not null and (p_c ->> 'opportunity_type') not in ('grant', 'government_financing', 'bank_financing', 'subsidy', 'training', 'digitalisation', 'ai_adoption', 'seminar', 'trade_fair', 'export', 'sourcing', 'development_programme') then return 'opportunity_type'; end if;
  if jsonb_typeof(coalesce(p_c -> 'funding_purposes', '[]'::jsonb)) <> 'array'
     or exists (select 1 from jsonb_array_elements(coalesce(p_c -> 'funding_purposes', '[]'::jsonb)) e
       where jsonb_typeof(e) <> 'string' or (e #>> '{}') not in ('equipment', 'machinery', 'working_capital', 'expansion', 'renovation', 'digitalisation', 'marketing', 'ai_adoption', 'training', 'export', 'import_sourcing')) then return 'funding_purposes'; end if;
  if jsonb_typeof(coalesce(p_c -> 'repayment_required', 'null'::jsonb)) not in ('boolean', 'null') then return 'repayment_required'; end if;
  if jsonb_typeof(coalesce(p_c -> 'is_guarantee', 'null'::jsonb)) not in ('boolean', 'null') then return 'is_guarantee'; end if;
  if jsonb_typeof(coalesce(p_c -> 'focus', '[]'::jsonb)) <> 'array' or exists (select 1 from jsonb_array_elements(coalesce(p_c -> 'focus', '[]'::jsonb)) e
       where jsonb_typeof(e) <> 'string' or (e #>> '{}') not in ('digitalisation', 'ai_adoption', 'export', 'green')) then return 'focus'; end if;
  if jsonb_typeof(coalesce(p_c -> 'restricted_to', '[]'::jsonb)) <> 'array' or exists (select 1 from jsonb_array_elements(coalesce(p_c -> 'restricted_to', '[]'::jsonb)) e
       where jsonb_typeof(e) <> 'string' or (e #>> '{}') not in ('women', 'youth', 'persons_with_disabilities', 'other_group')) then return 'restricted_to'; end if;
  -- A grant is never repayable; financing must not be presented as a grant.
  if (p_c ->> 'funding_type') = 'grant' and p_c -> 'repayment_required' = 'true'::jsonb then return 'grant_repayable'; end if;
  foreach k in array array['event_location', 'provider_country', 'financing_rate', 'fees', 'published_on', 'focus', 'restricted_to', 'is_guarantee'] loop
    if char_length(coalesce(p_c ->> k, '')) > 300 then return k; end if;
  end loop;
  foreach k in array array['sectors', 'states', 'documents', 'target_markets', 'eligible_countries'] loop
    if p_c ? k and jsonb_typeof(p_c -> k) <> 'null' then
      if jsonb_typeof(p_c -> k) <> 'array' or jsonb_array_length(p_c -> k) > 40
         or exists (select 1 from jsonb_array_elements(p_c -> k) e where jsonb_typeof(e) <> 'string' or char_length(e #>> '{}') > 200) then
        return k;
      end if;
    end if;
  end loop;
  return null;
end;
$$;
create or replace function public.gov_submit_candidate(p_source uuid, p_result uuid, p_external_key text, p_candidate jsonb)
returns text
language plpgsql security definer set search_path = '' as
$$
declare
  s public.gov_sources; prog public.gov_programmes; base public.gov_programme_versions;
  v_canon jsonb; v_sha text; v_problem text; v_diff jsonb := '{}'::jsonb; k text; v_flags text[] := '{}'; v_host text; v_kind text;
begin
  select * into s from public.gov_sources where id = p_source;
  if s.id is null then perform private.raise_error('not_found'); end if;
  v_problem := private.gov_candidate_problem(p_candidate);
  if v_problem is not null then
    perform private.gov_event('candidate.invalid', p_source, null, null, jsonb_build_object('key', left(p_external_key, 200), 'problem', v_problem));
    return 'invalid';
  end if;
  select * into prog from public.gov_programmes where source_id = p_source and external_key = p_external_key for update;
  if prog.id is not null and prog.current_version_id is not null then
    select * into base from public.gov_programme_versions where id = prog.current_version_id;
  end if;
  v_canon := private.gov_canonical(p_candidate);
  if base.id is not null then
    foreach k in array array['category', 'beneficiary_type', 'sectors', 'states', 'opportunity_type', 'funding_purposes', 'target_markets', 'event_location', 'provider_country', 'eligible_countries', 'repayment_required', 'financing_rate', 'fees', 'published_on', 'focus', 'restricted_to', 'is_guarantee'] loop
      if not (v_canon ? k) and base.data ? k then v_canon := v_canon || jsonb_build_object(k, base.data -> k); end if;
    end loop;
  end if;
  v_sha := encode(extensions.digest(convert_to(v_canon::text, 'utf8'), 'sha256'), 'hex');
  if base.id is not null then
    if base.data_sha256 = v_sha then
      update public.gov_programmes set last_checked_at = now(), missing_count = 0,
        verification_status = case when verification_status = 'unconfirmed' and publication_state in ('published', 'paused') then 'verified' else verification_status end
      where id = prog.id;
      update public.gov_change_proposals set status = 'superseded' where source_id = p_source and external_key = p_external_key and status = 'pending' and proposed_by is null;
      return 'unchanged';
    end if;
    foreach k in array array['name', 'description', 'funding_type', 'amount_min', 'amount_max', 'currency', 'application_channel',
      'application_url', 'info_url', 'opens_on', 'closes_on', 'application_status', 'documents', 'terms', 'rules',
      'category', 'beneficiary_type', 'sectors', 'states', 'opportunity_type', 'funding_purposes', 'target_markets', 'event_location', 'provider_country', 'eligible_countries', 'repayment_required', 'financing_rate', 'fees', 'published_on', 'focus', 'restricted_to', 'is_guarantee'] loop
      if base.data -> k is distinct from v_canon -> k then
        v_diff := v_diff || jsonb_build_object(k, jsonb_build_object('old', base.data -> k, 'new', v_canon -> k));
      end if;
    end loop;
    v_kind := case when v_canon ->> 'application_status' = 'closed' and base.data ->> 'application_status' is distinct from 'closed'
                   and (select count(*) from jsonb_object_keys(v_diff)) = 1 then 'closure' else 'change' end;
  else
    v_kind := 'new';
  end if;
  if (v_canon ->> 'application_url') is not null then
    v_host := private.gov_url_host(v_canon ->> 'application_url');
    if v_host is null or not (v_host = any (s.allowed_hosts)) then v_flags := v_flags || 'url_host_not_allowed'::text; end if;
    if base.id is null or base.data ->> 'application_url' is distinct from v_canon ->> 'application_url' then v_flags := v_flags || 'new_application_url'::text; end if;
  end if;
  v_host := private.gov_url_host(v_canon ->> 'info_url');
  if v_host is null or not (v_host = any (s.allowed_hosts)) then v_flags := v_flags || 'url_host_not_allowed'::text; end if;
  if (v_canon ->> 'extraction_status') is distinct from 'complete' then v_flags := v_flags || 'incomplete_extraction'::text; end if;
  if v_diff ? 'rules' then v_flags := v_flags || 'eligibility_changed'::text; end if;
  if v_diff ?| array['amount_min', 'amount_max'] then v_flags := v_flags || 'amount_changed'::text; end if;
  if v_diff ?| array['opens_on', 'closes_on'] then v_flags := v_flags || 'dates_changed'::text; end if;
  if v_diff ? 'documents' then v_flags := v_flags || 'documents_changed'::text; end if;
  update public.gov_change_proposals set status = 'superseded'
   where source_id = p_source and external_key = p_external_key and status = 'pending' and candidate_sha256 <> v_sha and proposed_by is null;
  begin
    insert into public.gov_change_proposals (source_id, programme_id, base_version_id, result_id, external_key, kind, candidate,
      candidate_sha256, diff, flags)
    values (p_source, prog.id, base.id, p_result, p_external_key, v_kind, v_canon, v_sha, v_diff, v_flags);
  exception when unique_violation then
    return 'duplicate';
  end;
  if prog.id is not null then
    update public.gov_programmes set last_checked_at = now(),
      verification_status = case when verification_status = 'verified' then 'verified' else 'pending_review' end where id = prog.id;
  end if;
  perform private.gov_event('candidate.queued', p_source, prog.id, null, jsonb_build_object('kind', v_kind, 'flags', v_flags));
  return 'queued';
end;
$$;
create or replace function public.gov_propose_manual(p_source uuid, p_programme uuid, p_candidate jsonb, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare
  v_user uuid := auth.uid(); s public.gov_sources; prog public.gov_programmes; base public.gov_programme_versions;
  v_canon jsonb; v_sha text; v_problem text; v_diff jsonb := '{}'::jsonb; k text; v_flags text[] := array['manual']; v_host text;
  v_key text; v_kind text; v_id uuid; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_platform_permission('gov:review') then perform private.raise_error('forbidden'); end if;
  if char_length(v_reason) not between 5 and 1000 then perform private.raise_error('invalid', 'reason'); end if;
  select * into s from public.gov_sources where id = p_source;
  if s.id is null then perform private.raise_error('not_found'); end if;
  v_problem := private.gov_candidate_problem(p_candidate);
  if v_problem is not null then perform private.raise_error('invalid', v_problem); end if;
  v_canon := private.gov_canonical(p_candidate);
  v_sha := encode(extensions.digest(convert_to(v_canon::text, 'utf8'), 'sha256'), 'hex');
  if p_programme is not null then
    select * into prog from public.gov_programmes where id = p_programme and source_id = p_source for update;
    if prog.id is null then perform private.raise_error('not_found'); end if;
    if prog.publication_state = 'archived' then perform private.raise_error('conflict', 'archived'); end if;
    if prog.current_version_id is not null then select * into base from public.gov_programme_versions where id = prog.current_version_id; end if;
    v_key := prog.external_key;
  else
    v_key := 'manual-' || left(regexp_replace(lower(v_canon ->> 'name'), '[^a-z0-9]+', '-', 'g'), 80) || '-' || substr(md5(p_source::text || (v_canon ->> 'name')), 1, 6);
    select * into prog from public.gov_programmes where source_id = p_source and external_key = v_key;
    if prog.id is not null then perform private.raise_error('conflict', 'programme_exists'); end if;
  end if;
  if base.id is not null then
    if base.data_sha256 = v_sha then perform private.raise_error('conflict', 'no_change'); end if;
    foreach k in array array['name', 'description', 'funding_type', 'amount_min', 'amount_max', 'currency', 'application_channel',
      'application_url', 'info_url', 'opens_on', 'closes_on', 'application_status', 'documents', 'terms', 'rules',
      'category', 'beneficiary_type', 'sectors', 'states', 'opportunity_type', 'funding_purposes', 'target_markets', 'event_location', 'provider_country', 'eligible_countries', 'repayment_required', 'financing_rate', 'fees', 'published_on', 'focus', 'restricted_to', 'is_guarantee'] loop
      if base.data -> k is distinct from v_canon -> k then
        v_diff := v_diff || jsonb_build_object(k, jsonb_build_object('old', base.data -> k, 'new', v_canon -> k));
      end if;
    end loop;
    v_kind := 'change';
  else
    v_kind := 'new';
  end if;
  if (v_canon ->> 'application_url') is not null then
    v_host := private.gov_url_host(v_canon ->> 'application_url');
    if v_host is null or not (v_host = any (s.allowed_hosts)) then v_flags := v_flags || 'url_host_not_allowed'::text; end if;
    if base.id is null or base.data ->> 'application_url' is distinct from v_canon ->> 'application_url' then v_flags := v_flags || 'new_application_url'::text; end if;
  end if;
  v_host := private.gov_url_host(v_canon ->> 'info_url');
  if v_host is null or not (v_host = any (s.allowed_hosts)) then v_flags := v_flags || 'url_host_not_allowed'::text; end if;
  if v_diff ? 'rules' then v_flags := v_flags || 'eligibility_changed'::text; end if;
  if v_diff ?| array['amount_min', 'amount_max'] then v_flags := v_flags || 'amount_changed'::text; end if;
  if v_diff ?| array['opens_on', 'closes_on'] then v_flags := v_flags || 'dates_changed'::text; end if;
  if v_diff ? 'documents' then v_flags := v_flags || 'documents_changed'::text; end if;
  begin
    insert into public.gov_change_proposals (source_id, programme_id, base_version_id, external_key, kind, candidate, candidate_sha256, diff, flags, proposed_by)
    values (p_source, prog.id, base.id, v_key, v_kind, v_canon, v_sha, v_diff, v_flags, v_user) returning id into v_id;
  exception when unique_violation then
    perform private.raise_error('conflict', 'duplicate');
  end;
  perform private.gov_event('proposal.manual_proposed', p_source, prog.id, v_id, jsonb_build_object('kind', v_kind, 'reason', left(v_reason, 500)));
  perform private.write_audit('gov.programme.proposed', null, 'gov_change_proposal', v_id::text, jsonb_build_object('kind', v_kind));
  return v_id;
end;
$$;
create or replace function private.gov_emit_events(p_programme uuid, p_version integer, p_kind text, p_flags text[]) returns void
language plpgsql security definer set search_path = '' as
$$
declare prog public.gov_programmes; v_category text; v_cats text[] := '{}'; c text; v_need text; v_name text; v_agency text;
begin
  select * into prog from public.gov_programmes where id = p_programme;
  select a.name into v_agency from public.gov_agencies a where a.id = prog.agency_id;
  insert into public.gov_programme_events (kind, programme_id, version_no, payload)
  values (p_kind, p_programme, p_version, jsonb_build_object('name', prog.name, 'agency', v_agency, 'application_status', prog.application_status,
    'closes_on', prog.closes_on, 'flags', to_jsonb(coalesce(p_flags, '{}'::text[]))));
  if p_kind = 'programme_verified' then v_cats := array['new_match'];
  elsif p_kind = 'programme_opened' then v_cats := array['opens'];
  elsif p_kind = 'deadline_changed' then v_cats := array['deadline'];
  elsif p_kind = 'programme_closed' then v_cats := array['unavailable'];
  elsif p_kind = 'programme_updated' then v_cats := array['rule_change'];
  end if;
  foreach c in array v_cats loop
    if c = 'new_match' then
      v_need := case prog.funding_type when 'financing' then 'financing' when 'grant' then 'grant' when 'subsidy' then 'grant' when 'training' then 'training' else 'growth' end;
      insert into public.gov_outbox (event_key, user_id, org_id, category, programme_id, version_no)
      select 'new_match:' || p_programme || ':' || coalesce(p_version, 0) || ':' || m.user_id, m.user_id, m.org_id, 'new_match', p_programme, p_version
      from public.gov_assistance_profiles ap
      join public.memberships m on m.org_id = ap.org_id and m.status = 'active' and m.role in ('owner', 'manager', 'staff')
      where v_need = any (ap.needs)
        or ap.interests && coalesce((select array(select jsonb_array_elements_text(v.data -> 'funding_purposes'))
             from public.gov_programme_versions v where v.id = prog.current_version_id), '{}'::text[])
      on conflict (event_key) do nothing;
    else
      insert into public.gov_outbox (event_key, user_id, org_id, category, programme_id, version_no)
      select c || ':' || p_programme || ':' || coalesce(p_version, 0) || ':' || m.user_id, m.user_id, m.org_id, c, p_programme, p_version
      from public.gov_saved s
      join public.memberships m on m.org_id = s.org_id and m.status = 'active' and m.role in ('owner', 'manager', 'staff')
      where s.programme_id = p_programme and s.tracking_status <> 'not_interested'
      on conflict (event_key) do nothing;
    end if;
  end loop;
end;
$$;
drop function public.gov_list_programmes(text, text, integer, integer, text);
create function public.gov_list_programmes(p_funding_type text default null, p_query text default null, p_limit integer default 30,
  p_offset integer default 0, p_category text default null)
returns table (
  id uuid, slug text, name text, agency_name text, funding_type text, amount_min numeric, amount_max numeric, currency text,
  application_status text, opens_on date, closes_on date, last_checked_at timestamptz, last_verified_at timestamptz,
  info_url text, application_url text, application_channel text, summary text, is_stale boolean,
  rules jsonb, verification_status text, category text, beneficiary_type text, sectors jsonb, states jsonb, attrs jsonb
)
language sql stable security definer set search_path = '' as
$$
  select p.id, p.slug, p.name, a.name, p.funding_type, p.amount_min, p.amount_max, p.currency,
    case when p.application_status in ('open', 'upcoming') and (p.last_checked_at is null or p.last_checked_at < now() - make_interval(hours => s.freshness_hours))
         then 'unknown' else p.application_status end,
    p.opens_on, p.closes_on, p.last_checked_at, p.last_verified_at,
    v.data ->> 'info_url', v.data ->> 'application_url', v.data ->> 'application_channel', left(v.data ->> 'description', 600),
    (p.last_checked_at is null or p.last_checked_at < now() - make_interval(hours => s.freshness_hours)),
    coalesce(v.data -> 'rules', '[]'::jsonb), p.verification_status, p.category, p.beneficiary_type,
    coalesce(v.data -> 'sectors', '[]'::jsonb), coalesce(v.data -> 'states', '[]'::jsonb),
    coalesce((select jsonb_object_agg(k, v.data -> k) from unnest(array['opportunity_type', 'funding_purposes', 'target_markets', 'event_location', 'provider_country', 'eligible_countries', 'repayment_required', 'financing_rate', 'fees', 'published_on', 'focus', 'restricted_to', 'is_guarantee']) k where v.data ? k), '{}'::jsonb)
  from public.gov_programmes p
  join public.gov_programme_versions v on v.id = p.current_version_id
  join public.gov_sources s on s.id = p.source_id
  join public.gov_agencies a on a.id = p.agency_id
  where p.publication_state = 'published'
    and (p_funding_type is null or p.funding_type = p_funding_type)
    and (p_category is null or p.category = p_category)
    and (p_query is null or p.name ilike '%' || replace(replace(left(p_query, 80), '%', ''), '_', '') || '%')
  order by p.name
  limit greatest(1, least(p_limit, 100)) offset greatest(0, p_offset)
$$;

revoke all on function public.gov_list_programmes(text, text, integer, integer, text) from public;
grant execute on function public.gov_list_programmes(text, text, integer, integer, text) to anon, authenticated;
