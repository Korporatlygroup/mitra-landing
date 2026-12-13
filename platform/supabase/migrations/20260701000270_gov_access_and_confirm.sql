-- 1. Programme detail and matching need a signed-in account.
-- 2. A publisher can confirm that a published programme is still as approved, so it does not stay "cannot assess" for ever.
-- Additive: no table or data change. Rollback: grant execute on the two read functions to anon again, restore news_conditions
-- from migration 20260701000246 and drop public.gov_confirm_programme.

-------------------------------------------------------------------------------------------------
-- Catalogue reads: authenticated only (they were also granted to anon until now)
-------------------------------------------------------------------------------------------------
revoke execute on function public.gov_list_programmes(text, text, integer, integer, text) from public, anon;
revoke execute on function public.gov_get_programme(text) from public, anon;
grant execute on function public.gov_list_programmes(text, text, integer, integer, text) to authenticated;
grant execute on function public.gov_get_programme(text) to authenticated;

-- A published article still shows anyone the conditions an editor typed on the article itself. Conditions inherited from a linked
-- programme are programme detail, so a signed-out caller no longer receives them.
create or replace function public.news_conditions(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select coalesce(jsonb_object_agg(x.id, x.c), '{}'::jsonb)
  from (select n.id, case when auth.uid() is null then n.conditions else private.news_effective_conditions(n.id, n.conditions) end c
        from public.news_posts n
        where n.id = any (p_ids[1:60]) and private.news_visible(n)) x
  where x.c is not null
$$;

-------------------------------------------------------------------------------------------------
-- Re-confirmation
-------------------------------------------------------------------------------------------------
-- A programme entered by hand is only "checked" at the moment it is approved: its source is never fetched, and an unchanged
-- re-entry is refused. After the source's freshness window it is shown as unconfirmed, with no way back. This records that a
-- person with publishing rights opened the official page and found the approved details unchanged. It cannot change any detail:
-- a change still goes through a proposal and a second administrator.
create function public.gov_confirm_programme(p_programme uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as
$$
declare prog public.gov_programmes; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_platform_permission('gov:publish') then perform private.raise_error('forbidden'); end if;
  if not private.gov_setting('publishing_enabled') then perform private.raise_error('conflict', 'publishing_disabled'); end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 1000 then perform private.raise_error('invalid', 'reason'); end if;
  select * into prog from public.gov_programmes where id = p_programme for update;
  if prog.id is null or prog.current_version_id is null or prog.publication_state not in ('published', 'paused') then
    perform private.raise_error('not_found');
  end if;
  if exists (select 1 from public.gov_change_proposals c where c.programme_id = prog.id and c.status in ('pending', 'needs_info')) then
    perform private.raise_error('conflict', 'pending_change');
  end if;
  update public.gov_programmes set verification_status = 'verified', last_checked_at = now(), last_verified_at = now(), version = version + 1
  where id = prog.id;
  perform private.gov_event('programme.confirmed', prog.source_id, prog.id, null,
    jsonb_build_object('reason', v_reason, 'version_id', prog.current_version_id));
  perform private.write_audit('gov.programme.confirmed', null, 'gov_programme', prog.id::text,
    jsonb_build_object('version_id', prog.current_version_id, 'reason', v_reason));
end;
$$;

revoke all on function public.gov_confirm_programme(uuid, text) from public, anon, authenticated;
grant execute on function public.gov_confirm_programme(uuid, text) to authenticated;
