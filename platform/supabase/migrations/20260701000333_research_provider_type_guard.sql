-- Only government agencies and government-backed banks may be published from the research queue.
-- A research record can move INTO "published" only if its payload states provider_type 'government' or 'government_backed_bank'.
-- Applies to new publishes only: records already published are not changed, re-checked or unpublished, and a record that is
-- already published can still be updated. The same rule is applied offline by scripts/opportunity-candidates.mjs.
-- Fires after opportunity_publication_guard (triggers run in name order), so that guard's existing messages are unchanged.
create or replace function private.research_provider_allowed(p_type text) returns boolean
language sql immutable set search_path = '' as
$$ select p_type = any (array['government', 'government_backed_bank']) $$;
revoke all on function private.research_provider_allowed(text) from public, anon, authenticated, service_role;

create function private.opportunity_provider_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.disposition <> 'published' or old.disposition = 'published' then return new; end if;
  if not coalesce(private.research_provider_allowed(new.payload->>'provider_type'), false) then
    raise exception 'only government or government-backed bank providers can be published' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function private.opportunity_provider_guard() from public, anon, authenticated, service_role;
create trigger opportunity_publication_provider_guard before update of disposition on public.opportunity_research
  for each row execute function private.opportunity_provider_guard();
