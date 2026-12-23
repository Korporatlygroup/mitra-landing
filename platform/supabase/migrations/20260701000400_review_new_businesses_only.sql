-- INOK reviews a business once, before its page first goes public (owner decision, 23 Dec 2026). After that the owner's changes
-- publish as they are saved; suspension by an administrator still applies. A business waiting for its first review can keep editing.
create function private.listing_profile_snapshot(p_org uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('profile', jsonb_build_object('business_name', bp.business_name,
        'category_id', bp.category_id, 'state', bp.state, 'district', bp.district,
        'category_ids', coalesce((select jsonb_agg(pc.category_id order by pc.position) from public.business_profile_categories pc
                                  where pc.org_id = p_org), jsonb_build_array(bp.category_id)),
        'country', bp.country, 'region', bp.region,
        'halal', jsonb_build_object('status', bp.halal_status, 'issuer', bp.halal_issuer, 'cert_ref', bp.halal_cert_ref,
                                    'expiry', bp.halal_expiry)))
  from public.business_profiles bp where bp.org_id = p_org
$$;

create function private.publish_if_live(p_org uuid, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.business_listings;
begin
  select * into l from public.business_listings where org_id = p_org for update;
  if l.org_id is null then return; end if;
  if l.review_status = 'pending_review' or l.live_status = 'published' then
    update public.business_listings set draft = draft || coalesce(private.listing_profile_snapshot(p_org), '{}'::jsonb)
    where org_id = p_org;
  end if;
  if l.live_status <> 'published' then return; end if;
  -- Publishing keeps its own permission: an editor without it saves a draft that a publisher's next save puts live.
  if not exists (select 1 from public.memberships m join public.role_permissions rp on rp.role = m.role and rp.permission = 'listing:publish'
                 where m.org_id = p_org and m.user_id = p_actor and m.status = 'active') then
    return;
  end if;
  -- An unfinished edit (a required field emptied) is kept as a draft and the public page stays as it was.
  begin
    perform private.apply_draft(p_org, p_actor);
    update public.business_listings set review_status = 'approved', review_reason = null, updated_at = now() where org_id = p_org;
    perform private.write_audit('listing.published_by_owner', p_org, 'business_listing', p_org::text, '{}'::jsonb);
  exception when sqlstate 'PT422' or sqlstate 'PT409' then
    null;
  end;
end;
$$;
revoke all on function private.listing_profile_snapshot(uuid), private.publish_if_live(uuid, uuid) from public, anon, authenticated;

create or replace function public.save_listing_draft(p_org uuid, p_data jsonb, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  l public.business_listings;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_permission(p_org, 'business:edit') then perform private.raise_error('forbidden'); end if;
  if (select o.type from public.organisations o where o.id = p_org) is distinct from 'business' then
    perform private.raise_error('invalid', 'org_not_business');
  end if;
  perform private.require_consent();
  perform private.check_rate_limit('listing:' || v_user, 120, interval '1 hour');
  if not exists (select 1 from public.business_profiles bp where bp.org_id = p_org) then
    perform private.raise_error('conflict', 'profile_required');
  end if;
  insert into public.business_listings (org_id) values (p_org) on conflict (org_id) do nothing;
  select * into l from public.business_listings where org_id = p_org for update;
  if p_expected_version is distinct from l.draft_version then perform private.raise_error('conflict', 'stale_version'); end if;

  update public.business_listings
  set draft = private.clean_listing_draft(l.draft, p_data), draft_version = l.draft_version + 1,
      review_status = case when review_status = 'pending_review' then review_status else 'editing' end, updated_at = now()
  where org_id = p_org;
  perform private.write_audit('listing.draft_saved', p_org, 'business_listing', p_org::text, '{}'::jsonb);
  perform private.publish_if_live(p_org, v_user);
  return jsonb_build_object('version', l.draft_version + 1);
end;
$$;

create or replace function public.submit_listing(p_org uuid, p_expected_version integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  l public.business_listings;
  bp public.business_profiles;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_permission(p_org, 'listing:publish') then perform private.raise_error('forbidden'); end if;
  perform private.require_consent();
  perform private.check_rate_limit('listing_submit:' || v_user, 20, interval '1 hour');
  select * into l from public.business_listings where org_id = p_org for update;
  if l.org_id is null then perform private.raise_error('not_found'); end if;
  if l.review_status = 'pending_review' then return; end if; -- retry-safe
  if l.review_status = 'approved' and l.live_status <> 'unpublished' then perform private.raise_error('conflict', 'nothing_to_submit'); end if;
  if p_expected_version is distinct from l.draft_version then perform private.raise_error('conflict', 'stale_version'); end if;
  perform private.assert_listing_complete(l.draft);
  select * into bp from public.business_profiles where org_id = p_org;
  if bp.org_id is null or (bp.country = 'MY' and bp.state is null) or (bp.country <> 'MY' and bp.region is null) then
    perform private.raise_error('invalid', 'listing_incomplete');
  end if;

  -- Approved once before: no second review. A suspended page stays suspended (apply_draft keeps it so).
  if l.published_at is not null then
    update public.business_listings set draft = draft || private.listing_profile_snapshot(p_org), submitted_at = now(), submitted_by = v_user
    where org_id = p_org;
    perform private.apply_draft(p_org, v_user);
    update public.business_listings set review_status = 'approved', review_reason = null, updated_at = now() where org_id = p_org;
    perform private.write_audit('listing.published_by_owner', p_org, 'business_listing', p_org::text, '{}'::jsonb);
    return;
  end if;

  update public.business_listings
  set draft = l.draft || private.listing_profile_snapshot(p_org),
      review_status = 'pending_review', submitted_at = now(), submitted_by = v_user, review_reason = null, updated_at = now()
  where org_id = p_org;
  perform private.add_listing_event(p_org, v_user, 'submitted', jsonb_build_object('draft_version', l.draft_version));
  perform private.write_audit('listing.submitted', p_org, 'business_listing', p_org::text, jsonb_build_object('draft_version', l.draft_version));
end;
$$;

create or replace function private.touch_listing_for_media(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.business_listings;
begin
  if (select o.type from public.organisations o where o.id = p_org) is distinct from 'business' then
    perform private.raise_error('invalid', 'org_not_business');
  end if;
  if not exists (select 1 from public.business_profiles bp where bp.org_id = p_org) then
    perform private.raise_error('conflict', 'profile_required');
  end if;
  insert into public.business_listings (org_id) values (p_org) on conflict (org_id) do nothing;
  select * into l from public.business_listings where org_id = p_org for update;
  update public.business_listings set draft_version = draft_version + 1, review_status = case when review_status = 'pending_review' then review_status else 'editing' end, updated_at = now() where org_id = p_org;
end;
$$;

create or replace function public.service_register_listing_media(p_org uuid, p_user uuid, p_kind text, p_mime text, p_size bigint, p_sha256 text, p_storage_path text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text;
  v_id uuid;
begin
  if not exists (
    select 1 from public.memberships m
    join public.organisations o on o.id = m.org_id and o.status = 'active'
    join public.role_permissions rp on rp.role = m.role and rp.permission = 'business:edit'
    where m.org_id = p_org and m.user_id = p_user and m.status = 'active'
  ) then
    perform private.raise_error('forbidden');
  end if;
  if p_kind is null or p_kind !~ '^(logo|banner|gallery_[1-6])$' then perform private.raise_error('invalid', 'invalid_data'); end if;
  if p_storage_path is null or p_storage_path !~ ('^listings/' || p_org::text || '/[A-Za-z0-9._-]{8,120}$') then
    perform private.raise_error('invalid', 'invalid_path');
  end if;
  perform private.touch_listing_for_media(p_org);
  delete from public.business_listing_media where org_id = p_org and kind = p_kind and state = 'draft' returning storage_path into v_old;
  insert into public.business_listing_media (org_id, kind, state, storage_path, mime_type, size_bytes, sha256, created_by)
  values (p_org, p_kind, 'draft', p_storage_path, p_mime, p_size, p_sha256, p_user)
  returning id into v_id;
  perform private.write_audit('listing.media_uploaded', p_org, 'business_listing', p_org::text, jsonb_build_object('kind', p_kind));
  perform private.publish_if_live(p_org, p_user);
  return jsonb_build_object('id', v_id, 'replaced_path', v_old);
end;
$$;

create or replace function public.remove_listing_media(p_org uuid, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_old text;
  v_had_draft boolean;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_permission(p_org, 'business:edit') then perform private.raise_error('forbidden'); end if;
  if p_kind is null or p_kind !~ '^(logo|banner|gallery_[1-6])$' then perform private.raise_error('invalid', 'invalid_data'); end if;
  perform private.require_consent();
  perform private.touch_listing_for_media(p_org);
  delete from public.business_listing_media where org_id = p_org and kind = p_kind and state = 'draft' returning storage_path into v_old;
  v_had_draft := found;
  if not v_had_draft and exists (select 1 from public.business_listing_media where org_id = p_org and kind = p_kind and state = 'live') then
    insert into public.business_listing_media (org_id, kind, state, created_by) values (p_org, p_kind, 'draft', v_user);
  end if;
  perform private.write_audit('listing.media_removed', p_org, 'business_listing', p_org::text, jsonb_build_object('kind', p_kind));
  perform private.publish_if_live(p_org, v_user);
  return jsonb_build_object('replaced_path', v_old);
end;
$$;

create or replace function public.save_business_profile(p_org uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_other text;
  v_has boolean;
begin
  perform private.save_business_profile_base(p_org, p_data); -- authorisation and every other rule
  v_has := exists (select 1 from public.business_profile_categories pc join public.business_categories c on c.id = pc.category_id
                   where pc.org_id = p_org and c.slug = 'other');
  if p_data ? 'category_other' then
    v_other := private.clean_other(p_data ->> 'category_other');
  else
    select bp.category_other into v_other from public.business_profiles bp where bp.org_id = p_org;
  end if;
  if not v_has then
    v_other := null;
  elsif v_other is null and (p_data ? 'category_slug' or p_data ? 'category_slugs' or p_data ? 'category_other') then
    perform private.raise_error('invalid', 'category_other_required');
  end if;
  update public.business_profiles set category_other = v_other where org_id = p_org and category_other is distinct from v_other;
  perform private.publish_if_live(p_org, auth.uid());
end;
$$;

-- Changes to pages that are already public and were waiting for a second review go live now.
do $$
declare r record;
begin
  for r in select org_id, submitted_by from public.business_listings where live_status = 'published' and review_status = 'pending_review' loop
    begin
      perform private.apply_draft(r.org_id, r.submitted_by);
      update public.business_listings set review_status = 'approved', review_reason = null, updated_at = now() where org_id = r.org_id;
    exception when sqlstate 'PT422' or sqlstate 'PT409' then
      update public.business_listings set review_status = 'editing', updated_at = now() where org_id = r.org_id;
    end;
  end loop;
end;
$$;
