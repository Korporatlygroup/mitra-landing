-- Phase 1 alignment: provider-stated conditions on opportunity articles, three profile answers they can ask about, and the
-- server functions behind in-app opportunity notices and the matching preview. Matching itself is done by one function in the
-- application (src/lib/conditions.ts); the database stores, validates and supplies facts.
--
-- Additive: new nullable or defaulted columns and new functions; re-declared functions keep their signatures.
-- Rollback: the previous application ignores the new columns and functions. Nothing is rewritten or removed.

alter table public.gov_assistance_profiles
  add column online_presence text[] not null default '{}' check (online_presence <@ array['website', 'social_media', 'marketplace', 'none']::text[]),
  add column selling_platforms text[] not null default '{}' check (selling_platforms <@ array['own_website', 'shopee', 'lazada', 'tiktok_shop', 'facebook', 'instagram', 'whatsapp', 'food_delivery', 'other']::text[]),
  add column chambers text[] not null default '{}' check (chambers <@ array['maicci', 'acccim', 'dpmm', 'micci', 'nccim', 'fmm', 'sme_association', 'other', 'none']::text[]);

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
      from unnest(array['interests', 'funding_amount', 'industries', 'target_markets', 'year_established', 'sells_online', 'online_platforms', 'memberships_note', 'halal', 'paid_up_capital', 'annual_turnover', 'country_of_incorporation', 'incorporated_on', 'state_of_incorporation', 'online_presence', 'selling_platforms', 'chambers']) k where p_data ? k));
    insert into public.gov_assistance_profiles as t (org_id, needs, business_size, employees, years_operating, registration, sector, state,
      community, citizenship, owner_age, updated_by, interests, funding_amount, industries, target_markets, year_established, sells_online, online_platforms, memberships_note, halal, paid_up_capital, annual_turnover, country_of_incorporation, incorporated_on, state_of_incorporation, online_presence, selling_platforms, chambers)
    values (p_org, v_needs, nullif(p_data ->> 'business_size', ''), (nullif(p_data ->> 'employees', ''))::int,
      (nullif(p_data ->> 'years_operating', ''))::int, nullif(p_data ->> 'registration', ''), nullif(left(p_data ->> 'sector', 80), ''),
      nullif(left(p_data ->> 'state', 60), ''), nullif(p_data ->> 'community', ''), nullif(p_data ->> 'citizenship', ''),
      (nullif(p_data ->> 'owner_age', ''))::int, auth.uid(), coalesce(r.interests, '{}'), r.funding_amount, coalesce(r.industries, '{}'), coalesce(r.target_markets, '{}'), r.year_established, r.sells_online, r.online_platforms, r.memberships_note, r.halal, r.paid_up_capital, r.annual_turnover, r.country_of_incorporation, r.incorporated_on, r.state_of_incorporation, coalesce(r.online_presence, '{}'), coalesce(r.selling_platforms, '{}'), coalesce(r.chambers, '{}'))
    on conflict (org_id) do update set needs = excluded.needs, business_size = excluded.business_size, employees = excluded.employees,
      years_operating = excluded.years_operating, registration = excluded.registration, sector = excluded.sector, state = excluded.state,
      community = excluded.community, citizenship = excluded.citizenship, owner_age = excluded.owner_age,
      interests = excluded.interests, funding_amount = excluded.funding_amount, industries = excluded.industries, target_markets = excluded.target_markets, year_established = excluded.year_established, sells_online = excluded.sells_online, online_platforms = excluded.online_platforms, memberships_note = excluded.memberships_note, halal = excluded.halal, paid_up_capital = excluded.paid_up_capital, annual_turnover = excluded.annual_turnover, country_of_incorporation = excluded.country_of_incorporation, incorporated_on = excluded.incorporated_on, state_of_incorporation = excluded.state_of_incorporation,
      online_presence = excluded.online_presence, selling_platforms = excluded.selling_platforms, chambers = excluded.chambers,
      version = t.version + 1, updated_by = auth.uid(), updated_at = now()
    returning version into v_new;
  exception when check_violation or invalid_text_representation or numeric_value_out_of_range then
    perform private.raise_error('invalid', 'invalid_data');
  end;
  return v_new;
end;
$$;

-- One list of condition fields for programme rules and article conditions.
create or replace function private.gov_valid_rule(p_rule jsonb) returns boolean
language sql immutable set search_path = '' as
$$ select jsonb_typeof(p_rule) = 'object'
   and (p_rule ->> 'field') in ('business_size', 'sector', 'state', 'registration', 'employees_min', 'employees_max',
        'years_operating_min', 'years_operating_max', 'paid_up_capital_min', 'annual_turnover_max', 'halal', 'citizenship', 'community', 'age_min', 'age_max', 'note',
        'country_of_incorporation', 'state_of_incorporation', 'incorporated_on', 'online_presence', 'selling_platform', 'chamber', 'target_market', 'interest')
   and (p_rule ->> 'op') in ('eq', 'in', 'gte', 'lte', 'note')
   and char_length(coalesce(p_rule ->> 'quote', '')) between 1 and 600 $$;

create function private.news_valid_conditions(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as
$$
declare g jsonb; r jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' or (p ->> 'match') is null or (p ->> 'match') not in ('all', 'any')
     or jsonb_typeof(p -> 'groups') is distinct from 'array' or jsonb_array_length(p -> 'groups') not between 1 and 8 then return false; end if;
  for g in select * from jsonb_array_elements(p -> 'groups') loop
    if jsonb_typeof(g) is distinct from 'object' or (g ->> 'match') is null or (g ->> 'match') not in ('all', 'any')
       or jsonb_typeof(g -> 'rules') is distinct from 'array' or jsonb_array_length(g -> 'rules') not between 1 and 12 then return false; end if;
    for r in select * from jsonb_array_elements(g -> 'rules') loop
      if private.gov_valid_rule(r) is not true then return false; end if;
    end loop;
  end loop;
  return true;
end;
$$;

alter table public.news_posts
  add column conditions jsonb check (conditions is null or private.news_valid_conditions(conditions)),
  add column notify_matches boolean not null default false;

-- The article's own conditions; otherwise those of its linked programmes (meeting any one programme is enough). A linked
-- programme that publishes no checkable condition leaves the article unrestricted.
create function private.news_effective_conditions(p_post uuid, p_own jsonb) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select coalesce(p_own, (
    select case when count(*) > 0 and bool_and(coalesce(jsonb_array_length(v.data -> 'rules'), 0) > 0)
      then jsonb_build_object('match', 'any', 'groups', jsonb_agg(jsonb_build_object('match', 'all', 'rules', v.data -> 'rules') order by g.name)) end
    from public.news_programmes l
    join public.gov_programmes g on g.id = l.programme_id and g.publication_state = 'published'
    join public.gov_programme_versions v on v.id = g.current_version_id
    where l.post_id = p_post))
$$;

create table public.news_distributions (
  post_id uuid primary key references public.news_posts (id) on delete cascade,
  distributed_at timestamptz not null default now(),
  matched integer not null,
  incomplete integer not null,
  not_matched integer not null,
  notices integer not null default 0
);
alter table public.news_distributions enable row level security;
revoke all on public.news_distributions from public, anon, authenticated;
create policy news_distributions_none on public.news_distributions for select using (false); -- read through the staff function only

-- Provider conditions of published articles are public information.
create function public.news_conditions(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select coalesce(jsonb_object_agg(x.id, x.c), '{}'::jsonb)
  from (select n.id, private.news_effective_conditions(n.id, n.conditions) c from public.news_posts n
        where n.id = any (p_ids[1:60]) and private.news_visible(n)) x
  where x.c is not null
$$;

create function public.admin_news_set_conditions(p_id uuid, p_conditions jsonb, p_notify boolean) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  perform private.assert_news_staff();
  update public.news_posts set conditions = p_conditions, notify_matches = coalesce(p_notify, false), updated_at = now() where id = p_id;
  if not found then perform private.raise_error('not_found'); end if;
  perform private.write_audit('news.conditions', null, 'news_post', p_id::text, jsonb_build_object('notify', coalesce(p_notify, false)));
exception when check_violation then
  perform private.raise_error('invalid', 'invalid_conditions');
end;
$$;

create function public.admin_news_conditions(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare n public.news_posts;
begin
  perform private.assert_news_staff();
  select * into n from public.news_posts where id = p_id;
  if n.id is null then perform private.raise_error('not_found'); end if;
  return jsonb_build_object('conditions', n.conditions, 'notify', n.notify_matches,
    'effective', private.news_effective_conditions(n.id, n.conditions), 'sectors', n.sectors, 'states', n.states,
    'distribution', (select to_jsonb(d) - 'post_id' from public.news_distributions d where d.post_id = n.id));
end;
$$;

-- Facts about registered businesses for the server-side matcher. Never exposed to a browser: the application returns only
-- counts to staff and writes notices to members.
create function public.opportunity_audience() returns jsonb
language sql stable security definer set search_path = '' as
$$
  select coalesce(jsonb_agg(jsonb_build_object(
    'org_id', o.id,
    'users', coalesce((select jsonb_agg(m.user_id) from public.memberships m where m.org_id = o.id and m.status = 'active' and m.role in ('owner', 'manager', 'staff')), '[]'::jsonb),
    'email_ok', exists (select 1 from public.memberships m join public.news_prefs p on p.user_id = m.user_id and p.weekly_email join auth.users u on u.id = m.user_id
      where m.org_id = o.id and m.status = 'active' and u.email_confirmed_at is not null
        and not exists (select 1 from public.email_suppressions s where s.email = lower(u.email))),
    'assist', (select to_jsonb(a) - 'updated_by' from public.gov_assistance_profiles a where a.org_id = o.id),
    'business', (select jsonb_build_object('state', b.state, 'registration_status', b.registration_status, 'category', c.slug)
      from public.business_profiles b left join public.business_categories c on c.id = b.category_id where b.org_id = o.id)
  ) order by o.id), '[]'::jsonb)
  from public.organisations o
  where o.type = 'business' and o.status = 'active'
$$;

-- Published opportunities an editor asked INOK to announce, that have not been announced yet.
create function public.opportunity_pending() returns jsonb
language sql stable security definer set search_path = '' as
$$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'sectors', x.sectors, 'states', x.states, 'conditions', private.news_effective_conditions(x.id, x.conditions))), '[]'::jsonb)
  from (select n.* from public.news_posts n
        where n.notify_matches and private.news_visible(n)
          and (n.deadline_on is null or n.deadline_on >= (now() at time zone 'Asia/Kuala_Lumpur')::date)
          and (coalesce(n.event_ends_on, n.event_starts_on) is null or coalesce(n.event_ends_on, n.event_starts_on) >= (now() at time zone 'Asia/Kuala_Lumpur')::date)
          and not exists (select 1 from public.news_distributions d where d.post_id = n.id)
        order by coalesce(n.publish_at, n.created_at) limit 10) x
$$;

-- Records one announcement and its in-app notices together; a second call for the same article does nothing.
create function public.opportunity_record(p_post uuid, p_users uuid[], p_matched integer, p_incomplete integer, p_not_matched integer) returns integer
language plpgsql security definer set search_path = '' as
$$
declare v_slug text; v_count integer;
begin
  select slug into v_slug from public.news_posts n where n.id = p_post and n.notify_matches and private.news_visible(n);
  if v_slug is null then return 0; end if;
  insert into public.news_distributions (post_id, matched, incomplete, not_matched) values (p_post, p_matched, p_incomplete, p_not_matched) on conflict do nothing;
  if not found then return 0; end if;
  insert into public.notifications (user_id, kind, entity_type, entity_id)
  select distinct u.id, 'news_match', 'news_post', v_slug from auth.users u where u.id = any (p_users);
  get diagnostics v_count = row_count;
  update public.news_distributions set notices = v_count where post_id = p_post;
  return v_count;
end;
$$;

-- Opportunity notices stay inside the application: no email is queued for them.
create or replace function private.enqueue_notification_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind like 'gov.%' or new.kind in ('news_reminder', 'news_match') then return new; end if;
  insert into private.notification_email_queue (notification_id, status, last_error)
  select new.id,
         case when exists (select 1 from public.email_preferences p where p.user_id = new.user_id and not p.transactional) then 'skipped' else 'pending' end,
         case when exists (select 1 from public.email_preferences p where p.user_id = new.user_id and not p.transactional) then 'opted_out' end
  on conflict (notification_id) do nothing;
  return new;
end;
$$;

-- The digest gets what it needs to apply the same matching as everything else.
create or replace function public.news_digest_items(p_since timestamptz, p_language text, p_topics text[], p_sectors text[], p_states text[]) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.slug, 'title', x.title, 'summary', x.summary, 'category', x.category,
      'conditions', private.news_effective_conditions(x.id, x.conditions)) order by x.at desc), '[]'::jsonb)
  from (select n.id, n.slug, n.title, n.summary, n.category, n.conditions, coalesce(n.publish_at, n.created_at) at from public.news_posts n
        where private.news_visible(n) and coalesce(n.publish_at, n.created_at) >= p_since and n.language = p_language
          and (n.category = any (p_topics) or n.tags && p_topics or (n.category in ('news', 'policy', 'guides', 'stories') and 'community' = any (p_topics)))
          and (n.deadline_on is null or n.deadline_on >= current_date)
          and (cardinality(n.sectors) = 0 or cardinality(p_sectors) = 0 or n.sectors && p_sectors)
          and (cardinality(n.states) = 0 or cardinality(p_states) = 0 or n.states && p_states)
        order by coalesce(n.publish_at, n.created_at) desc limit 20) x;
$$;

revoke all on function private.news_valid_conditions(jsonb), private.news_effective_conditions(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.news_conditions(uuid[]), public.admin_news_set_conditions(uuid, jsonb, boolean), public.admin_news_conditions(uuid),
  public.opportunity_audience(), public.opportunity_pending(), public.opportunity_record(uuid, uuid[], integer, integer, integer) from public, anon, authenticated;
grant execute on function public.news_conditions(uuid[]) to anon, authenticated;
grant execute on function public.admin_news_set_conditions(uuid, jsonb, boolean), public.admin_news_conditions(uuid) to authenticated;
grant execute on function public.opportunity_audience(), public.opportunity_pending(), public.opportunity_record(uuid, uuid[], integer, integer, integer) to service_role;
