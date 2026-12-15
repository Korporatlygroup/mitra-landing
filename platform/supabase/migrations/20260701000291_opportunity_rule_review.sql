-- Two people review an exact official quotation for a machine-evaluable
-- mandatory rule. Research explanations alone never become matcher rules.
alter table public.opportunity_rules add column approved_rule jsonb;
alter table public.opportunity_rules add column proposed_rule jsonb;
alter table public.opportunity_rules add column proposed_by uuid;
alter table public.opportunity_rules add column proposed_at timestamptz;
alter table public.opportunity_rules add constraint opportunity_approved_rule_consistent
  check ((approved = false and approved_rule is null) or
         (approved = true and approved_rule is not null and proposed_rule is not null and approved_rule = proposed_rule));
alter table public.opportunity_rules add constraint opportunity_rule_proposal_consistent
  check ((proposed_rule is null and proposed_by is null and proposed_at is null) or
         (proposed_rule is not null and proposed_by is not null and proposed_at is not null));

create function public.review_opportunity_rule(p_release text, p_rule_id text, p_rule jsonb, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_rule public.opportunity_rules; v_parent public.opportunity_research;
begin
  if auth.uid() is null or not private.has_platform_permission('gov:review') then
    raise exception 'not permitted' using errcode='42501';
  end if;
  if length(btrim(coalesce(p_reason,''))) < 8 or length(p_reason) > 1000
    or private.gov_valid_rule(p_rule) is not true
    or length(btrim(coalesce(p_rule->>'quote',''))) < 8
    or p_rule - 'field' - 'op' - 'value' - 'quote' <> '{}'::jsonb then
    raise exception 'official quotation and specific review reason required' using errcode='22023';
  end if;
  select * into v_rule from public.opportunity_rules
    where release_id=p_release and rule_id=p_rule_id for update;
  if not found then raise exception 'rule missing' using errcode='P0002'; end if;
  select * into v_parent from public.opportunity_research
    where release_id=p_release and kind='programme' and external_id=v_rule.programme_id;
  if v_parent.disposition <> 'verified'
    or v_rule.payload->>'verification_status' <> 'Official source cited'
    or v_rule.payload->>'rule_type' <> 'mandatory'
    or v_rule.payload->>'inok_candidate_field' is null
    or p_rule->>'field' is distinct from v_rule.payload->>'inok_candidate_field'
    or p_rule->>'op' is distinct from v_rule.payload->>'operator'
    or v_rule.payload->>'evidence_url' !~ '^https://[^[:space:]/?#]+'
    or v_rule.approved or v_rule.proposed_rule is not null then
    raise exception 'rule requires verified official evidence and a supported mandatory mapping' using errcode='22023';
  end if;
  if p_rule->'value' is distinct from v_rule.payload->'value' then
    raise exception 'matcher value must equal cited research value' using errcode='22023';
  end if;
  if (p_rule->>'op') in ('gte','lte') and jsonb_typeof(p_rule->'value') <> 'number' then
    raise exception 'numeric comparison requires a number' using errcode='22023';
  end if;
  update public.opportunity_rules set proposed_rule=p_rule, proposed_by=auth.uid(), proposed_at=now(), review_reason=p_reason
    where release_id=p_release and rule_id=p_rule_id;
  insert into public.opportunity_review_events(actor,release_id,kind,external_id,new_disposition,reason)
    values(auth.uid(),p_release,'rule',p_rule_id,'proposed',p_reason);
end $$;
revoke all on function public.review_opportunity_rule(text,text,jsonb,text) from public, anon;
grant execute on function public.review_opportunity_rule(text,text,jsonb,text) to authenticated;

create function public.decide_opportunity_rule(p_release text, p_rule_id text, p_approve boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_rule public.opportunity_rules; v_parent public.opportunity_research;
begin
  if auth.uid() is null or not private.has_platform_permission('gov:publish') then
    raise exception 'not permitted' using errcode='42501';
  end if;
  if length(btrim(coalesce(p_reason,''))) < 8 or length(p_reason) > 1000 then
    raise exception 'independent source review reason required' using errcode='22023';
  end if;
  select * into v_rule from public.opportunity_rules where release_id=p_release and rule_id=p_rule_id for update;
  if not found then raise exception 'rule missing' using errcode='P0002'; end if;
  select * into v_parent from public.opportunity_research where release_id=p_release and kind='programme' and external_id=v_rule.programme_id;
  if v_rule.proposed_rule is null or v_rule.approved or v_rule.proposed_by = auth.uid() or v_parent.disposition <> 'verified' then
    raise exception 'a different publisher must review a pending rule for a verified programme' using errcode='42501';
  end if;
  if p_approve then
    update public.opportunity_rules set approved=true, approved_rule=proposed_rule, reviewed_by=auth.uid(), reviewed_at=now(), review_reason=p_reason
      where release_id=p_release and rule_id=p_rule_id;
  else
    update public.opportunity_rules set proposed_rule=null, proposed_by=null, proposed_at=null, reviewed_by=auth.uid(), reviewed_at=now(), review_reason=p_reason
      where release_id=p_release and rule_id=p_rule_id;
  end if;
  insert into public.opportunity_review_events(actor,release_id,kind,external_id,new_disposition,reason)
    values(auth.uid(),p_release,'rule',p_rule_id,case when p_approve then 'approved' else 'rejected' end,p_reason);
end $$;
revoke all on function public.decide_opportunity_rule(text,text,boolean,text) from public, anon;
grant execute on function public.decide_opportunity_rule(text,text,boolean,text) to authenticated;

-- Even a publisher cannot promote a record the supplied research explicitly
-- marks held, unavailable or past its participation window.
create function private.opportunity_publication_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.disposition <> 'published' then return new; end if;
  if new.kind='watchlist' or new.kind='programme'
    or coalesce(new.payload->>'availability_status','') in ('Unverified','Closed','Suspended','Expired','Active but temporarily closed','Announced but not operational')
    or coalesce(new.payload->>'route_state','')='hold' then
    raise exception 'held or unavailable research cannot be published' using errcode='22023';
  end if;
  if new.kind='event' and (coalesce(new.payload->>'calendar_state','')='hold'
    or nullif(new.payload->>'end_date','') is null
    or (new.payload->>'end_date')::date < (now() at time zone 'Asia/Kuala_Lumpur')::date) then
    raise exception 'held or past event cannot be published' using errcode='22023';
  end if;
  if new.kind='tender' and (nullif(new.payload->>'closes_at','') is null
    or (new.payload->>'closes_at')::timestamptz <= now()
    or (new.payload->>'briefing_required_at') is not null and (new.payload->>'briefing_required_at')::timestamptz < now()) then
    raise exception 'closed tender or passed mandatory briefing cannot be published' using errcode='22023';
  end if;
  return new;
end $$;
revoke all on function private.opportunity_publication_guard() from public, anon, authenticated, service_role;
create trigger opportunity_publication_guard before update of disposition on public.opportunity_research
  for each row execute function private.opportunity_publication_guard();

-- Prepare one News draft per research announcement atomically. The advisory
-- lock prevents two simultaneous staff requests from creating duplicate drafts.
create function public.stage_opportunity_announcement(p_release text, p_id text, p_data jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_record public.opportunity_research; v_id uuid;
begin
  if auth.uid() is null or not private.has_platform_permission('gov:review')
    or not private.has_platform_permission('content:edit') then
    raise exception 'not permitted' using errcode='42501';
  end if;
  select * into v_record from public.opportunity_research
    where release_id=p_release and kind='announcement' and external_id=p_id;
  if not found or v_record.disposition <> 'verified' then
    raise exception 'verified announcement required' using errcode='22023';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object'
    or coalesce(p_data->>'source_url','') !~ '^https://[^[:space:]/?#]+'
    or p_data->>'title' is distinct from v_record.payload->>'title'
    or p_data->>'summary' is distinct from v_record.payload->>'summary'
    or p_data->>'source_url' is distinct from v_record.payload->>'official_url'
    or p_data->>'publisher' is distinct from v_record.payload->>'publisher'
    or p_data->>'language' is distinct from 'en' then
    raise exception 'draft must preserve researched title, summary and source' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(length(p_data->>'source_url')::text || ':' || (p_data->>'source_url') || lower(p_data->>'title'), 0));
  if exists (select 1 from public.news_posts n where n.source_url=p_data->>'source_url' and lower(n.title)=lower(p_data->>'title')) then
    raise exception 'article already exists for this source and title' using errcode='23505';
  end if;
  v_id := (public.admin_news_save(null,p_data,null)->>'id')::uuid;
  insert into public.opportunity_review_events(actor,release_id,kind,external_id,new_disposition,reason)
    values(auth.uid(),p_release,'announcement_draft',p_id,'draft_prepared','Source-linked draft prepared for editorial review');
  return v_id;
end $$;
revoke all on function public.stage_opportunity_announcement(text,text,jsonb) from public, anon;
grant execute on function public.stage_opportunity_announcement(text,text,jsonb) to authenticated;
