-- Private, versioned research intake. Publication is a separate human decision.
create table public.opportunity_releases (
  id text primary key,
  imported_at timestamptz not null default now(),
  source_sha256 text not null check (source_sha256 ~ '^[a-f0-9]{64}$'),
  record_count integer not null check (record_count >= 0)
);

create table public.opportunity_research (
  release_id text not null references public.opportunity_releases(id) on delete restrict,
  kind text not null check (kind in ('programme','event','tender','resource','announcement','watchlist')),
  external_id text not null,
  payload jsonb not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  disposition text not null default 'awaiting_verification'
    check (disposition in ('awaiting_verification','verified','published','duplicate','rejected','expired')),
  reason text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_until timestamptz,
  primary key (release_id, kind, external_id),
  check (disposition = 'awaiting_verification' or (reason is not null and reviewed_by is not null and reviewed_at is not null)),
  check (disposition <> 'published' or review_until is not null)
);
create index opportunity_research_queue on public.opportunity_research(disposition, kind);

create table public.opportunity_sources (
  release_id text not null references public.opportunity_releases(id) on delete restrict,
  source_id text not null,
  payload jsonb not null,
  primary key (release_id, source_id)
);
create table public.opportunity_rules (
  release_id text not null references public.opportunity_releases(id) on delete restrict,
  rule_id text not null,
  programme_id text not null,
  parent_kind text not null default 'programme' check (parent_kind = 'programme'),
  payload jsonb not null,
  approved boolean not null default false,
  review_reason text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  primary key (release_id, rule_id),
  foreign key (release_id, parent_kind, programme_id) references public.opportunity_research(release_id, kind, external_id) deferrable initially deferred
);
-- The cross-kind FK above is supplemented by importer validation; all referenced IDs must be programmes.
create table public.opportunity_actions (
  release_id text not null references public.opportunity_releases(id) on delete restrict,
  action_id text not null,
  record_id text not null,
  parent_kind text not null check (parent_kind in ('event','tender','resource')),
  payload jsonb not null,
  approved boolean not null default false,
  review_until timestamptz,
  reviewed_by uuid,
  reviewed_at timestamptz,
  primary key (release_id, action_id),
  foreign key (release_id, parent_kind, record_id) references public.opportunity_research(release_id, kind, external_id) deferrable initially deferred
);

create table public.opportunity_review_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  release_id text not null,
  kind text not null,
  external_id text not null,
  old_disposition text,
  new_disposition text not null,
  reason text not null
);
create trigger opportunity_review_events_immutable before update or delete on public.opportunity_review_events
  for each row execute function private.gov_events_immutable();
create trigger opportunity_review_events_no_truncate before truncate on public.opportunity_review_events
  for each statement execute function private.gov_events_immutable();

alter table public.opportunity_releases enable row level security;
alter table public.opportunity_research enable row level security;
alter table public.opportunity_sources enable row level security;
alter table public.opportunity_rules enable row level security;
alter table public.opportunity_actions enable row level security;
alter table public.opportunity_review_events enable row level security;

create policy opportunity_staff_read on public.opportunity_releases for select to authenticated using (private.has_platform_permission('gov:view'));
create policy opportunity_staff_read on public.opportunity_research for select to authenticated using (private.has_platform_permission('gov:view'));
create policy opportunity_staff_read on public.opportunity_sources for select to authenticated using (private.has_platform_permission('gov:view'));
create policy opportunity_staff_read on public.opportunity_rules for select to authenticated using (private.has_platform_permission('gov:view'));
create policy opportunity_staff_read on public.opportunity_actions for select to authenticated using (private.has_platform_permission('gov:view'));
create policy opportunity_staff_read on public.opportunity_review_events for select to authenticated using (private.has_platform_permission('gov:view'));
grant select on public.opportunity_releases, public.opportunity_research, public.opportunity_sources,
  public.opportunity_rules, public.opportunity_actions, public.opportunity_review_events to authenticated;

create function public.review_opportunity_record(p_release text, p_kind text, p_id text,
  p_disposition text, p_reason text, p_review_until timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_old text; v_payload jsonb; v_first_reviewer uuid;
begin
  if auth.uid() is null or not (case when p_disposition='published'
      then private.has_platform_permission('gov:publish') else private.has_platform_permission('gov:review') end) then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_disposition not in ('published','verified','duplicate','rejected','expired','awaiting_verification')
     or length(btrim(coalesce(p_reason,''))) < 8 then
    raise exception 'review decision and reason required' using errcode = '22023';
  end if;
  select disposition, payload, reviewed_by into v_old, v_payload, v_first_reviewer from public.opportunity_research
    where release_id=p_release and kind=p_kind and external_id=p_id for update;
  if not found then raise exception 'record missing' using errcode = 'P0002'; end if;
  if p_disposition='published' then
    if v_old <> 'verified' or v_first_reviewer = auth.uid() then
      raise exception 'a separate reviewer must verify this record before publication' using errcode='42501';
    end if;
    if p_review_until is null or p_review_until <= now() then raise exception 'fresh review required' using errcode='22023'; end if;
    if p_kind in ('watchlist','programme') then
      raise exception 'use the existing programme approval workflow; watchlist cannot be published' using errcode='22023';
    end if;
    if p_kind='event' and v_payload->>'calendar_state'='hold' then
      raise exception 'held event requires a new reviewed revision' using errcode='22023';
    end if;
  end if;
  update public.opportunity_research set disposition=p_disposition, reason=p_reason,
    reviewed_by=auth.uid(), reviewed_at=now(), review_until=p_review_until
    where release_id=p_release and kind=p_kind and external_id=p_id;
  insert into public.opportunity_review_events(actor,release_id,kind,external_id,old_disposition,new_disposition,reason)
    values(auth.uid(),p_release,p_kind,p_id,v_old,p_disposition,p_reason);
end $$;
revoke all on function public.review_opportunity_record(text,text,text,text,text,timestamptz) from public, anon;
grant execute on function public.review_opportunity_record(text,text,text,text,text,timestamptz) to authenticated;

-- No raw research payload, watchlist, or evidence is exposed to ordinary users.
create function public.list_reviewed_opportunities(p_kind text default null, p_query text default null, p_within_days integer default null)
returns table(kind text, external_id text, title text, provider text, summary text,
  country text, area text, starts_on date, ends_on date, closes_at timestamptz, sectors text[], venue text, calendar_state text, published_on date)
language sql security definer set search_path = '' stable as $$
  select r.kind, r.external_id,
    coalesce(r.payload->>'official_name',r.payload->>'title'),
    coalesce(r.payload->>'agency',r.payload->>'issuer',r.payload->>'provider',r.payload->>'publisher'),
    coalesce(r.payload->>'description',r.payload->>'business_use',r.payload->>'summary'),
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
    and (p_query is null or concat_ws(' ',r.payload->>'title',r.payload->>'issuer',r.payload->>'provider',r.payload->>'business_use',r.payload->>'summary')
      ilike '%' || left(p_query,80) || '%')
    and (r.kind <> 'tender' or (r.payload->>'closes_at')::timestamptz > now())
    and (p_within_days is null or (r.kind='tender' and (r.payload->>'closes_at')::timestamptz <= now() + make_interval(days => least(greatest(p_within_days,1),90))))
    and (r.kind <> 'event' or (r.payload->>'end_date')::date >= current_date)
  order by case when r.kind='event' then (r.payload->>'start_date')::date end nulls last, r.external_id
  limit 200
$$;
revoke all on function public.list_reviewed_opportunities(text,text,integer) from public, anon;
grant execute on function public.list_reviewed_opportunities(text,text,integer) to authenticated;

create function public.review_opportunity_action(p_release text, p_action text, p_reason text, p_review_until timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.opportunity_actions; s public.opportunity_sources; r public.opportunity_research;
begin
  if auth.uid() is null or not private.has_platform_permission('gov:publish') then raise exception 'not permitted' using errcode='42501'; end if;
  if length(btrim(coalesce(p_reason,''))) < 8 or p_review_until <= now() then raise exception 'fresh evidence and reason required' using errcode='22023'; end if;
  select * into a from public.opportunity_actions where release_id=p_release and action_id=p_action for update;
  if not found then raise exception 'action missing' using errcode='P0002'; end if;
  select * into r from public.opportunity_research where release_id=p_release and kind=a.parent_kind and external_id=a.record_id;
  select * into s from public.opportunity_sources where release_id=p_release and source_id=a.payload->>'source_id';
  if r.disposition <> 'published' or r.review_until <= now() or s.payload->>'url' is distinct from a.payload->>'url'
     or r.reviewed_by = auth.uid()
     or a.payload->>'route_state'='hold'
     or a.payload->>'url' !~ '^https://[^[:space:]/?#]+' then
    raise exception 'parent, source, or URL is unverified' using errcode='22023';
  end if;
  update public.opportunity_actions set approved=true, review_until=p_review_until, reviewed_by=auth.uid(), reviewed_at=now()
    where release_id=p_release and action_id=p_action;
  insert into public.opportunity_review_events(actor,release_id,kind,external_id,new_disposition,reason)
    values(auth.uid(),p_release,'action',p_action,'published',p_reason);
end $$;
revoke all on function public.review_opportunity_action(text,text,text,timestamptz) from public, anon;
grant execute on function public.review_opportunity_action(text,text,text,timestamptz) to authenticated;

create function public.list_reviewed_opportunity_actions()
returns table(kind text, external_id text, action_id text, role text, label text, href text)
language sql security definer set search_path = '' stable as $$
  select a.parent_kind, a.record_id, a.action_id, a.payload->>'role', a.payload->>'label', a.payload->>'url'
  from public.opportunity_actions a
  join public.opportunity_research r on r.release_id=a.release_id and r.kind=a.parent_kind and r.external_id=a.record_id
  join public.opportunity_sources s on s.release_id=a.release_id and s.source_id=a.payload->>'source_id'
  where auth.uid() is not null and a.approved and a.review_until > now()
    and r.disposition='published' and r.review_until > now()
    and s.payload->>'url'=a.payload->>'url' and a.payload->>'url' ~ '^https://[^[:space:]/?#]+'
    and (a.payload->>'opens_at' is null or (a.payload->>'opens_at')::timestamptz <= now())
    and (a.payload->>'cutoff' is null or a.payload->>'cutoff_kind' not in ('application_by','abstract_by','booth_close','bid_close')
      or case when a.payload->>'cutoff' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        then (a.payload->>'cutoff')::date > (now() at time zone 'Asia/Kuala_Lumpur')::date
        else (a.payload->>'cutoff')::timestamptz > now() end)
  limit 500
$$;
revoke all on function public.list_reviewed_opportunity_actions() from public, anon;
grant execute on function public.list_reviewed_opportunity_actions() to authenticated;
