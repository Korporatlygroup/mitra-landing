-- Business gallery photos and personal profile pictures (additive; builds on 20260701000310_listing_media.sql).
--
-- 1. Gallery: up to six extra photos per business, stored in the same table and the same draft -> approved flow as the logo and cover
--    image. A photo is a "kind" of gallery_1 .. gallery_6 (the slot), so the existing unique (org, kind, state) rule, the
--    publish trigger and the read functions keep working unchanged. Public visitors only ever see approved (live) photos.
-- 2. Personal profile picture: two new nullable columns on public.profiles (nobody can write them directly; they are set only by
--    the functions below) and three functions. The picture is private to its owner: it is never shown on the public business page,
--    and the file is served only to the signed-in owner.
--
-- Rollback: supabase/rollback/000360_down.sql (drops the functions and columns, restores the narrower kind check).

alter table public.business_listing_media drop constraint business_listing_media_kind_check;
alter table public.business_listing_media
  add constraint business_listing_media_kind_check check (kind ~ '^(logo|banner|gallery_[1-6])$');

-- Same bodies as 310, with the wider kind rule.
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
  return jsonb_build_object('replaced_path', v_old);
end;
$$;

-- Personal profile picture. The bytes live in the private listing-media bucket under avatars/<user>/; the path is only read by the
-- functions below. Only the trusted server registers one, after validation, metadata stripping and a clean scan.
alter table public.profiles add column avatar_path text check (avatar_path ~ '^avatars/[0-9a-f-]{36}/[A-Za-z0-9._-]{8,120}$');
alter table public.profiles add column avatar_mime text check (avatar_mime in ('image/png', 'image/jpeg', 'image/webp'));
alter table public.profiles add constraint profiles_avatar_pair check ((avatar_path is null) = (avatar_mime is null));

create function public.service_register_user_avatar(p_user uuid, p_mime text, p_storage_path text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text;
begin
  if p_user is null or p_storage_path is null or p_storage_path !~ ('^avatars/' || p_user::text || '/[A-Za-z0-9._-]{8,120}$') then
    perform private.raise_error('invalid', 'invalid_path');
  end if;
  select avatar_path into v_old from public.profiles where id = p_user for update;
  if not found then perform private.raise_error('not_found'); end if;
  update public.profiles set avatar_path = p_storage_path, avatar_mime = p_mime where id = p_user;
  return jsonb_build_object('replaced_path', v_old);
end;
$$;

create function public.remove_my_avatar()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_old text;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  select avatar_path into v_old from public.profiles where id = v_user for update;
  update public.profiles set avatar_path = null, avatar_mime = null where id = v_user;
  return jsonb_build_object('replaced_path', v_old);
end;
$$;

-- Where the caller's own picture is (null when there is none). Nobody can ask for another person's.
create function public.get_my_avatar()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  p public.profiles;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  select * into p from public.profiles where id = v_user;
  if p.avatar_path is null then return null; end if;
  return jsonb_build_object('storage_path', p.avatar_path, 'mime_type', p.avatar_mime);
end;
$$;

revoke all on function public.service_register_user_avatar(uuid, text, text), public.remove_my_avatar(), public.get_my_avatar()
  from public, anon, authenticated, service_role;
grant execute on function public.service_register_user_avatar(uuid, text, text) to service_role;
grant execute on function public.remove_my_avatar(), public.get_my_avatar() to authenticated;

-- Who may see a person's picture. A picture is personal: it is shown only to the person, to the active members of any organisation they belong to,
-- and to the members of the other organisation in a conversation the person has written in. Never on a public page, never to a stranger.
create function private.can_see_avatar(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    p_user = auth.uid()
    or exists (select 1 from public.memberships a join public.memberships b on b.org_id = a.org_id and b.status = 'active'
               where a.user_id = auth.uid() and a.status = 'active' and b.user_id = p_user)
    or exists (select 1 from public.enquiry_messages em join public.enquiries e on e.id = em.enquiry_id
               join public.memberships m on m.user_id = auth.uid() and m.status = 'active' and m.org_id in (e.buyer_org_id, e.seller_org_id)
               where em.sender_user_id = p_user)
  );
$$;

-- Of these people, the ones the caller may see a picture for (one round trip for a whole conversation or member list).
create function public.visible_avatars(p_users uuid[])
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(p.id), '{}'::uuid[])
  from public.profiles p
  where p.id = any (coalesce(p_users, '{}'::uuid[])) and p.avatar_path is not null and private.can_see_avatar(p.id);
$$;

-- The storage details of one person's picture, when the caller may see it (used by the serving route).
create function public.get_visible_avatar(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare p public.profiles;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not private.can_see_avatar(p_user) then return null; end if;
  select * into p from public.profiles where id = p_user;
  if p.avatar_path is null then return null; end if;
  return jsonb_build_object('storage_path', p.avatar_path, 'mime_type', p.avatar_mime);
end;
$$;

revoke all on function private.can_see_avatar(uuid), public.visible_avatars(uuid[]), public.get_visible_avatar(uuid) from public, anon, authenticated, service_role;
grant execute on function public.visible_avatars(uuid[]), public.get_visible_avatar(uuid) to authenticated;

