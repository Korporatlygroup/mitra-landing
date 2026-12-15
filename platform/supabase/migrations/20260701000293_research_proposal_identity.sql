-- Research proposals require a real authorized proposer. A null proposer is reserved for monitor fetches.
create function private.gov_research_proposer_required() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.external_key like 'research-%' and new.proposed_by is null then
    raise exception 'research proposal requires an identified reviewer' using errcode='42501';
  end if;
  return new;
end $$;
revoke all on function private.gov_research_proposer_required() from public,anon,authenticated,service_role;
create trigger gov_research_proposer_required before insert or update on public.gov_change_proposals
  for each row execute function private.gov_research_proposer_required();
