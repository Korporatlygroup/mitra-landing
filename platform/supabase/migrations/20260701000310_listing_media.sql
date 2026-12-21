-- Business logo and cover image (additive).
-- An upload is a DRAFT: it marks the listing as edited, so it goes through the same submit and review as every other listing change.
-- When the reviewer approves (apply_draft raises live_version) a trigger makes the draft images public. Nothing existing is altered.
-- Only clean-scanned files are ever registered (the upload route refuses when the scanner is unavailable).
-- Rollback: drop the trigger and the functions; the previous application never reads the table or the bucket.

create table public.business_listing_media (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  kind text not null check (kind in ('logo', 'banner')),
  state text not null check (state in ('draft', 'live')),
  -- Null only on a draft that removes the live image.
  storage_path text unique check (storage_path ~ '^listings/[0-9a-f-]{36}/[A-Za-z0-9._-]{8,120}$'),
  mime_type text check (mime_type in ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes bigint check (size_bytes between 1 and 5242880),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (org_id, kind, state),
  check (storage_path is not null or state = 'draft'),
  check ((storage_path is null) = (mime_type is null))
);
-- No grants: rows are read and written only through the functions below. The policy states who a row belongs to if one is ever added.
alter table public.business_listing_media enable row level security;
create policy business_listing_media_read on public.business_listing_media for select to authenticated
  using (private.is_member(org_id) or private.has_platform_permission('listing:review'));
revoke all on public.business_listing_media from public, anon, authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-media', 'listing-media', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Shared by upload and removal: the listing must be editable, and the change counts as a draft change.
create function private.touch_listing_for_media(p_org uuid)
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
  if l.review_status = 'pending_review' then perform private.raise_error('conflict', 'listing_under_review'); end if;
  update public.business_listings set draft_version = draft_version + 1, review_status = 'editing', updated_at = now() where org_id = p_org;
end;
$$;

-- Trusted server only, after validation, metadata stripping and a clean scan. Returns the replaced draft object so it can be deleted.
create function public.service_register_listing_media(p_org uuid, p_user uuid, p_kind text, p_mime text, p_size bigint, p_sha256 text, p_storage_path text)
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
  if p_kind is null or p_kind not in ('logo', 'banner') then perform private.raise_error('invalid', 'invalid_data'); end if;
  if p_storage_path is null or p_storage_path !~ ('^listings/' || p_org::text || '/[A-Za-z0-9._-]{8,120}$') then
    perform private.raise_error('invalid', 'invalid_path');
  end if;
  perform private.touch_listing_for_media(p_org);
  delete from public.business_listing_media where org_id = p_org and kind = p_kind and state = 'draft' returning storage_path into v_old;
  insert into public.business_listing_media (org_id, kind, state, storage_path, mime_type, size_bytes, sha256, created_by)
  values (p_org, p_kind, 'draft', p_storage_path, p_mime, p_size, p_sha256, p_user)
  returning id into v_id;
  perform private.write_audit('listing.media_uploaded', p_org, 'business_listing', p_org::text, jsonb_build_object('kind', p_kind));
  return jsonb_build_object('id', v_id, 'replaced_path', v_old);
end;
$$;

-- Discards a waiting upload; with none waiting, asks for the live image to be removed at the next approval.
create function public.remove_listing_media(p_org uuid, p_kind text)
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
  if p_kind is null or p_kind not in ('logo', 'banner') then perform private.raise_error('invalid', 'invalid_data'); end if;
  perform private.require_consent();
  perform private.touch_listing_for_media(p_org);
  delete from public.business_listing_media where org_id = p_org and kind = p_kind and state = 'draft' returning storage_path into v_old;
  v_had_draft := found;
  if not v_had_draft and exists (select 1 from public.business_listing_media where org_id = p_org and kind = p_kind and state = 'live') then
    insert into public.business_listing_media (org_id, kind, state, created_by) values (p_org, p_kind, 'draft', v_user);
  end if;
  perform private.write_audit('listing.media_removed', p_org, 'business_listing', p_org::text, jsonb_build_object('kind', p_kind));
  return jsonb_build_object('replaced_path', v_old);
end;
$$;

-- The owner's (and the reviewer's) view: what is public now and what is waiting.
create function public.list_org_listing_media(p_org uuid)
returns table (id uuid, kind text, state text, removal boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not (private.has_permission(p_org, 'business:edit') or private.has_platform_permission('listing:review')) then
    perform private.raise_error('forbidden');
  end if;
  return query select m.id, m.kind, m.state, m.storage_path is null from public.business_listing_media m where m.org_id = p_org;
end;
$$;

-- Public: ids of the approved images of published listings.
create function public.get_listing_media(p_slugs text[])
returns table (slug text, kind text, id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select l.slug, m.kind, m.id
  from public.business_listings l
  join public.organisations o on o.id = l.org_id and o.status = 'active'
  join public.business_listing_media m on m.org_id = l.org_id and m.state = 'live'
  where l.live_status = 'published' and l.slug = any (p_slugs[1:48])
$$;

-- Where the bytes are, only if the caller may see them: an approved image of a published listing, or the owner's / reviewer's own view.
create function public.get_listing_media_object(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m public.business_listing_media;
  v_public boolean;
begin
  select * into m from public.business_listing_media x where x.id = p_id;
  if m.id is null or m.storage_path is null then perform private.raise_error('not_found'); end if;
  v_public := m.state = 'live' and exists (select 1 from public.business_listings l join public.organisations o on o.id = l.org_id
                                           where l.org_id = m.org_id and l.live_status = 'published' and o.status = 'active');
  if not v_public and not (auth.uid() is not null
       and (private.has_permission(m.org_id, 'business:edit') or private.has_platform_permission('listing:review'))) then
    perform private.raise_error('not_found');
  end if;
  return jsonb_build_object('storage_path', m.storage_path, 'mime_type', m.mime_type);
end;
$$;

create function private.publish_listing_media()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.business_listing_media m
  where m.org_id = new.org_id and m.state = 'live'
    and exists (select 1 from public.business_listing_media d where d.org_id = m.org_id and d.kind = m.kind and d.state = 'draft');
  delete from public.business_listing_media where org_id = new.org_id and state = 'draft' and storage_path is null;
  update public.business_listing_media set state = 'live' where org_id = new.org_id and state = 'draft';
  return null;
end;
$$;

create trigger publish_listing_media after update of live_version on public.business_listings
  for each row when (new.live_version > old.live_version) execute function private.publish_listing_media();

revoke all on function private.touch_listing_for_media(uuid), private.publish_listing_media(),
  public.service_register_listing_media(uuid, uuid, text, text, bigint, text, text), public.remove_listing_media(uuid, text),
  public.list_org_listing_media(uuid), public.get_listing_media(text[]), public.get_listing_media_object(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.service_register_listing_media(uuid, uuid, text, text, bigint, text, text) to service_role;
grant execute on function public.remove_listing_media(uuid, text), public.list_org_listing_media(uuid) to authenticated;
grant execute on function public.get_listing_media(text[]), public.get_listing_media_object(uuid) to anon, authenticated;
