-- Business posts: free-form updates on a business page, with pictures, video, documents and a link.
-- Additive. All access goes through the functions below; the tables have no direct grants.
-- A post is public only when it is published, not hidden by INOK, and the business page itself is public. A file is public only
-- after the malware sweep has passed it. Rollback: supabase/rollback/000410_down.sql (keeps the tables and their rows).

create table public.business_posts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null default '' check (char_length(body) <= 5000),
  link_url text check (link_url is null or (char_length(link_url) <= 500 and link_url ~ '^https?://[^\s<>"''\\]+$')),
  status text not null default 'draft' check (status in ('draft', 'published', 'unpublished', 'removed')),
  hidden boolean not null default false,
  hidden_reason text check (char_length(hidden_reason) <= 1000),
  pinned boolean not null default false,
  published_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index business_posts_org on public.business_posts (org_id, pinned desc, published_at desc);
create unique index business_posts_one_pin on public.business_posts (org_id) where pinned;

create table public.business_post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.business_posts (id) on delete cascade,
  org_id uuid not null references public.organisations (id) on delete cascade,
  kind text not null check (kind in ('image', 'video', 'document')),
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes between 1 and 26214400),
  sha256 text not null,
  file_name text not null check (char_length(file_name) between 1 and 160),
  caption text check (char_length(caption) <= 200),
  position integer not null default 0,
  scan_status text not null default 'pending' check (scan_status in ('pending', 'clean', 'infected', 'failed')),
  scan_engine text,
  scan_attempts integer not null default 0,
  scan_due_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index business_post_media_post on public.business_post_media (post_id, position);
create index business_post_media_scan on public.business_post_media (scan_due_at) where scan_status in ('pending', 'failed');

create table public.business_post_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.business_posts (id) on delete cascade,
  reporter_user_id uuid not null references auth.users (id) on delete cascade,
  reason public.report_reason not null,
  note text check (char_length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  handled_by uuid references auth.users (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index business_post_reports_once on public.business_post_reports (post_id, reporter_user_id) where status = 'open';

-- Removed storage objects, deleted by the sweep.
create table public.business_post_purges (storage_path text primary key, queued_at timestamptz not null default now());

alter table public.business_posts enable row level security;
alter table public.business_post_media enable row level security;
alter table public.business_post_reports enable row level security;
alter table public.business_post_purges enable row level security;
create policy business_posts_read on public.business_posts for select to authenticated
  using (private.is_member(org_id) or private.has_platform_permission('listing:review'));
create policy business_post_media_read on public.business_post_media for select to authenticated
  using (private.is_member(org_id) or private.has_platform_permission('listing:review'));
create policy business_post_reports_read on public.business_post_reports for select to authenticated
  using (private.has_platform_permission('listing:review'));
create policy business_post_purges_read on public.business_post_purges for select to authenticated using (false);
revoke all on public.business_posts, public.business_post_media, public.business_post_reports, public.business_post_purges
  from public, anon, authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-media', 'post-media', false, 26214400, array['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm', 'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict (id) do nothing;

create function private.queue_post_media_purge() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.business_post_purges (storage_path) values (old.storage_path) on conflict do nothing;
  return old;
end;
$$;
create trigger business_post_media_purge after delete on public.business_post_media
  for each row execute function private.queue_post_media_purge();

create function private.post_public(p public.business_posts) returns boolean language sql stable security definer set search_path = '' as $$
  select p.status = 'published' and not p.hidden and exists (
    select 1 from public.business_listings l join public.organisations o on o.id = l.org_id
    where l.org_id = p.org_id and l.live_status = 'published' and o.status = 'active')
$$;

-- p_owner: the business's own team sees files still being checked; everyone else only files that passed.
create function private.post_json(p public.business_posts, p_owner boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'body', p.body, 'link_url', p.link_url, 'pinned', p.pinned, 'published_at', p.published_at,
      'updated_at', p.updated_at,
      'media', coalesce((select jsonb_agg(
          jsonb_build_object('id', m.id, 'kind', m.kind, 'mime_type', m.mime_type, 'size_bytes', m.size_bytes, 'file_name', m.file_name,
            'caption', m.caption)
          || case when p_owner then jsonb_build_object('scan_status', m.scan_status) else '{}'::jsonb end
          order by m.position, m.created_at)
        from public.business_post_media m where m.post_id = p.id and (p_owner or m.scan_status = 'clean')), '[]'::jsonb))
    || case when p_owner then jsonb_build_object('status', p.status, 'hidden', p.hidden, 'hidden_reason', p.hidden_reason,
         'version', p.version, 'created_at', p.created_at) else '{}'::jsonb end
$$;

create function private.post_business(p_org uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('slug', l.slug, 'name', l.live_name,
      'logo_id', (select x.id from public.business_listing_media x where x.org_id = l.org_id and x.kind = 'logo' and x.state = 'live'),
      'verified', exists (select 1 from public.verification_claims c where c.org_id = l.org_id and c.status = 'approved'))
  from public.business_listings l where l.org_id = p_org
$$;

create function private.assert_post_editor(p_org uuid, p_permission text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_permission(p_org, p_permission) then perform private.raise_error('forbidden'); end if;
  if (select o.type from public.organisations o where o.id = p_org) is distinct from 'business' then
    perform private.raise_error('invalid', 'org_not_business');
  end if;
  perform private.require_consent();
  return v_user;
end;
$$;

create function public.save_business_post(p_org uuid, p_post uuid, p_data jsonb, p_expected_version integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.assert_post_editor(p_org, 'business:edit');
  v_body text := btrim(replace(coalesce(p_data ->> 'body', ''), E'\r', ''));
  v_link text := nullif(btrim(coalesce(p_data ->> 'link_url', '')), '');
  p public.business_posts;
begin
  if jsonb_typeof(p_data) is distinct from 'object' then perform private.raise_error('invalid', 'invalid_data'); end if;
  if char_length(v_body) > 5000 or v_body ~ '[\x01-\x08\x0b\x0c\x0e-\x1f]' then perform private.raise_error('invalid', 'post_too_long'); end if;
  if (select count(*) from regexp_matches(v_body, 'https?://', 'gi')) > 5 then perform private.raise_error('invalid', 'post_too_many_links'); end if;
  if v_link is not null then
    if v_link !~* '^https?://' then v_link := 'https://' || v_link; end if;
    if char_length(v_link) > 500 or v_link !~* '^https?://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9-]+)+(:[0-9]{1,5})?([/?#][^\s<>"''\\]*)?$' then
      perform private.raise_error('invalid', 'invalid_url');
    end if;
  end if;
  if p_post is null then
    perform private.check_rate_limit('post_create:' || v_user, 30, interval '1 hour');
    insert into public.business_posts (org_id, author_id, body, link_url) values (p_org, v_user, v_body, v_link) returning * into p;
  else
    perform private.check_rate_limit('post_save:' || v_user, 120, interval '1 hour');
    select * into p from public.business_posts where id = p_post and org_id = p_org and status <> 'removed' for update;
    if p.id is null then perform private.raise_error('not_found'); end if;
    if p_expected_version is distinct from p.version then perform private.raise_error('conflict', 'stale_version'); end if;
    -- A published post can be edited only by someone who may publish, and may not be emptied.
    if p.status = 'published' then
      if not private.has_permission(p_org, 'listing:publish') then perform private.raise_error('forbidden'); end if;
      if v_body = '' and v_link is null and not exists (select 1 from public.business_post_media m where m.post_id = p.id) then
        perform private.raise_error('invalid', 'post_empty');
      end if;
    end if;
    update public.business_posts set body = v_body, link_url = v_link, version = version + 1, updated_at = now() where id = p.id returning * into p;
  end if;
  if jsonb_typeof(p_data -> 'captions') = 'object' then
    update public.business_post_media m set caption = nullif(left(btrim(c.value), 200), '')
    from jsonb_each_text(p_data -> 'captions') c where m.post_id = p.id and m.id::text = c.key;
  end if;
  perform private.write_audit('post.saved', p_org, 'business_post', p.id::text, '{}'::jsonb);
  return jsonb_build_object('id', p.id, 'version', p.version);
end;
$$;

create function public.set_business_post_status(p_org uuid, p_post uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.assert_post_editor(p_org, 'listing:publish');
  p public.business_posts;
begin
  select * into p from public.business_posts where id = p_post and org_id = p_org and status <> 'removed' for update;
  if p.id is null then perform private.raise_error('not_found'); end if;
  if p_action = 'publish' then
    if p.status = 'published' then return; end if;
    perform private.check_rate_limit('post_publish:' || p_org, 20, interval '1 day');
    if p.body = '' and p.link_url is null and not exists (
         select 1 from public.business_post_media m where m.post_id = p.id and m.scan_status <> 'infected') then
      perform private.raise_error('invalid', 'post_empty');
    end if;
    if p.body <> '' and exists (select 1 from public.business_posts q where q.org_id = p_org and q.id <> p.id and q.status = 'published'
                                and q.body = p.body and q.published_at > now() - interval '1 day') then
      perform private.raise_error('conflict', 'post_duplicate');
    end if;
    update public.business_posts set status = 'published', published_at = coalesce(published_at, now()), updated_at = now() where id = p.id;
  elsif p_action = 'unpublish' then
    update public.business_posts set status = 'unpublished', pinned = false, updated_at = now() where id = p.id;
  elsif p_action = 'remove' then
    update public.business_posts set status = 'removed', pinned = false, updated_at = now() where id = p.id;
    delete from public.business_post_media where post_id = p.id;
  elsif p_action = 'pin' then
    if p.status <> 'published' then perform private.raise_error('conflict', 'post_not_published'); end if;
    update public.business_posts set pinned = false where org_id = p_org and pinned and id <> p.id;
    update public.business_posts set pinned = true, updated_at = now() where id = p.id;
  elsif p_action = 'unpin' then
    update public.business_posts set pinned = false, updated_at = now() where id = p.id;
  else
    perform private.raise_error('invalid', 'invalid_data');
  end if;
  perform private.write_audit('post.' || p_action, p_org, 'business_post', p.id::text, '{}'::jsonb);
end;
$$;

create function public.list_org_posts(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not private.is_member(p_org) then perform private.raise_error('forbidden'); end if;
  return jsonb_build_object(
    'business_public', exists (select 1 from public.business_listings l where l.org_id = p_org and l.live_status = 'published'),
    'posts', coalesce((select jsonb_agg(private.post_json(p, true) order by p.created_at desc)
                       from public.business_posts p where p.org_id = p_org and p.status <> 'removed'), '[]'::jsonb));
end;
$$;

create function public.get_public_posts(p_slug text, p_limit integer default 10, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  select l.org_id into v_org from public.business_listings l join public.organisations o on o.id = l.org_id
  where l.slug = p_slug and l.live_status = 'published' and o.status = 'active';
  if v_org is null then perform private.raise_error('not_found'); end if;
  return jsonb_build_object(
    'business', private.post_business(v_org),
    'total', (select count(*) from public.business_posts p where p.org_id = v_org and p.status = 'published' and not p.hidden),
    'posts', coalesce((select jsonb_agg(private.post_json(x, false) order by x.pinned desc, x.published_at desc)
                       from (select * from public.business_posts p where p.org_id = v_org and p.status = 'published' and not p.hidden
                             order by p.pinned desc, p.published_at desc
                             limit least(greatest(coalesce(p_limit, 10), 1), 30) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb));
end;
$$;

create function public.get_public_post(p_post uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.business_posts;
begin
  select * into p from public.business_posts where id = p_post;
  if p.id is null or not private.post_public(p) then perform private.raise_error('not_found'); end if;
  return jsonb_build_object('business', private.post_business(p.org_id), 'post', private.post_json(p, false));
end;
$$;

create function public.get_post_media_access(p_media uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  m public.business_post_media;
  p public.business_posts;
begin
  select * into m from public.business_post_media where id = p_media;
  if m.id is null then perform private.raise_error('not_found'); end if;
  select * into p from public.business_posts where id = m.post_id;
  if not (m.scan_status = 'clean' and private.post_public(p))
     and not (m.scan_status <> 'infected' and auth.uid() is not null
              and (private.is_member(m.org_id) or (private.has_platform_permission('listing:review') and m.scan_status = 'clean'))) then
    perform private.raise_error('not_found');
  end if;
  return jsonb_build_object('storage_path', m.storage_path, 'mime_type', m.mime_type, 'file_name', m.file_name, 'kind', m.kind);
end;
$$;

create function public.service_register_post_media(p_org uuid, p_user uuid, p_post uuid, p_kind text, p_mime text, p_size bigint,
  p_sha256 text, p_storage_path text, p_file_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  p public.business_posts;
begin
  if not exists (
    select 1 from public.memberships m
    join public.organisations o on o.id = m.org_id and o.status = 'active' and o.type = 'business'
    join public.role_permissions rp on rp.role = m.role and rp.permission = 'business:edit'
    where m.org_id = p_org and m.user_id = p_user and m.status = 'active') then
    perform private.raise_error('forbidden');
  end if;
  select * into p from public.business_posts where id = p_post and org_id = p_org and status <> 'removed' for update;
  if p.id is null then perform private.raise_error('not_found'); end if;
  if p_storage_path is null or p_storage_path !~ ('^posts/' || p_org::text || '/[A-Za-z0-9._-]{8,120}$') then
    perform private.raise_error('invalid', 'invalid_path');
  end if;
  if (select count(*) from public.business_post_media x where x.post_id = p_post and x.kind = p_kind)
       >= (case p_kind when 'image' then 10 when 'video' then 1 when 'document' then 3 else 0 end) then
    perform private.raise_error('invalid', 'post_too_many_files');
  end if;
  if (select coalesce(sum(x.size_bytes), 0) from public.business_post_media x where x.org_id = p_org) + p_size > 209715200 then
    perform private.raise_error('invalid', 'post_storage_full');
  end if;
  insert into public.business_post_media (post_id, org_id, kind, storage_path, mime_type, size_bytes, sha256, file_name, position, created_by)
  values (p_post, p_org, p_kind, p_storage_path, p_mime, p_size, p_sha256, left(p_file_name, 160),
    coalesce((select max(x.position) + 1 from public.business_post_media x where x.post_id = p_post), 0), p_user)
  returning id into v_id;
  update public.business_posts set updated_at = now() where id = p_post;
  return jsonb_build_object('id', v_id);
end;
$$;

create function public.remove_post_media(p_org uuid, p_media uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.assert_post_editor(p_org, 'business:edit');
  m public.business_post_media;
  p public.business_posts;
begin
  select * into m from public.business_post_media where id = p_media and org_id = p_org;
  if m.id is null then perform private.raise_error('not_found'); end if;
  select * into p from public.business_posts where id = m.post_id for update;
  if p.status = 'published' then
    if not private.has_permission(p_org, 'listing:publish') then perform private.raise_error('forbidden'); end if;
    if p.body = '' and p.link_url is null and not exists (select 1 from public.business_post_media x where x.post_id = p.id and x.id <> m.id) then
      perform private.raise_error('invalid', 'post_empty');
    end if;
  end if;
  delete from public.business_post_media where id = m.id;
  perform private.write_audit('post.media_removed', p_org, 'business_post', m.post_id::text, '{}'::jsonb);
end;
$$;

create function public.report_business_post(p_post uuid, p_reason public.report_reason, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  p public.business_posts;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  perform private.require_consent();
  perform private.check_rate_limit('post_report:' || v_user, 10, interval '1 hour');
  select * into p from public.business_posts where id = p_post;
  if p.id is null or not private.post_public(p) then perform private.raise_error('not_found'); end if;
  if private.is_member(p.org_id) then perform private.raise_error('forbidden'); end if;
  insert into public.business_post_reports (post_id, reporter_user_id, reason, note)
  values (p_post, v_user, p_reason, nullif(left(btrim(coalesce(p_note, '')), 500), '')) on conflict do nothing;
end;
$$;

create function public.admin_list_posts(p_filter text default 'reported')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_platform_permission('listing:review') then perform private.raise_error('forbidden'); end if;
  if p_filter not in ('reported', 'hidden', 'recent') then perform private.raise_error('invalid', 'invalid_data'); end if;
  return coalesce((select jsonb_agg(private.post_json(x, true) || jsonb_build_object(
        'business', private.post_business(x.org_id), 'org_id', x.org_id,
        'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', r.reason, 'note', r.note, 'created_at', r.created_at) order by r.created_at)
                             from public.business_post_reports r where r.post_id = x.id and r.status = 'open'), '[]'::jsonb))
      order by x.updated_at desc)
    from (select * from public.business_posts p where p.status <> 'removed' and case p_filter
            when 'reported' then exists (select 1 from public.business_post_reports r where r.post_id = p.id and r.status = 'open')
            when 'hidden' then p.hidden else p.status = 'published' end
          order by p.updated_at desc limit 100) x), '[]'::jsonb);
end;
$$;

create function public.admin_moderate_post(p_post uuid, p_action text, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
  p public.business_posts;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_platform_permission('listing:review') then perform private.raise_error('forbidden'); end if;
  select * into p from public.business_posts where id = p_post and status <> 'removed' for update;
  if p.id is null then perform private.raise_error('not_found'); end if;
  if private.is_member(p.org_id) then perform private.raise_error('forbidden', 'conflict_of_interest'); end if;
  if p_action = 'hide' then
    if char_length(v_reason) < 5 or char_length(v_reason) > 1000 then perform private.raise_error('invalid', 'reason_required'); end if;
    update public.business_posts set hidden = true, hidden_reason = v_reason, pinned = false, updated_at = now() where id = p.id;
    update public.business_post_reports set status = 'actioned', handled_by = v_user, handled_at = now() where post_id = p.id and status = 'open';
  elsif p_action = 'restore' then
    update public.business_posts set hidden = false, hidden_reason = null, updated_at = now() where id = p.id;
  elsif p_action = 'dismiss' then
    update public.business_post_reports set status = 'dismissed', handled_by = v_user, handled_at = now() where post_id = p.id and status = 'open';
  else
    perform private.raise_error('invalid', 'invalid_data');
  end if;
  perform private.write_audit('post.moderation_' || p_action, p.org_id, 'business_post', p.id::text, '{}'::jsonb);
end;
$$;

-- ---------------------------------------------------------------- sweep (service role only)
create function public.service_claim_post_scans(p_limit integer)
returns table (id uuid, storage_path text, mime_type text, sha256 text) language sql security definer set search_path = '' as $$
  update public.business_post_media m set scan_due_at = now() + interval '10 minutes', scan_attempts = m.scan_attempts + 1
  where m.id in (select x.id from public.business_post_media x
                 where x.scan_status in ('pending', 'failed') and x.scan_attempts < 12 and x.scan_due_at <= now()
                 order by x.scan_due_at limit least(greatest(p_limit, 1), 10) for update skip locked)
  returning m.id, m.storage_path, m.mime_type, m.sha256
$$;

create function public.service_finish_post_scan(p_id uuid, p_result text, p_engine text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_result = 'clean' then
    update public.business_post_media set scan_status = 'clean', scan_engine = left(p_engine, 120) where id = p_id;
  elsif p_result = 'infected' then
    update public.business_post_media set scan_status = 'infected', scan_engine = left(p_engine, 120) where id = p_id;
    insert into public.business_post_purges (storage_path) select storage_path from public.business_post_media where id = p_id
      on conflict do nothing;
  else
    update public.business_post_media set scan_status = 'failed', scan_due_at = now() + interval '2 minutes' where id = p_id;
  end if;
end;
$$;

create function public.service_list_post_purges(p_limit integer)
returns setof text language sql stable security definer set search_path = '' as $$
  select storage_path from public.business_post_purges order by queued_at limit least(greatest(p_limit, 1), 100)
$$;

create function public.service_complete_post_purge(p_path text)
returns void language sql security definer set search_path = '' as $$
  delete from public.business_post_purges where storage_path = p_path
$$;

revoke all on function private.queue_post_media_purge(), private.post_public(public.business_posts),
  private.post_json(public.business_posts, boolean), private.post_business(uuid), private.assert_post_editor(uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.save_business_post(uuid, uuid, jsonb, integer), public.set_business_post_status(uuid, uuid, text),
  public.list_org_posts(uuid), public.get_public_posts(text, integer, integer), public.get_public_post(uuid),
  public.get_post_media_access(uuid), public.service_register_post_media(uuid, uuid, uuid, text, text, bigint, text, text, text),
  public.remove_post_media(uuid, uuid), public.report_business_post(uuid, public.report_reason, text), public.admin_list_posts(text),
  public.admin_moderate_post(uuid, text, text), public.service_claim_post_scans(integer), public.service_finish_post_scan(uuid, text, text),
  public.service_list_post_purges(integer), public.service_complete_post_purge(text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_public_posts(text, integer, integer), public.get_public_post(uuid), public.get_post_media_access(uuid)
  to anon, authenticated;
grant execute on function public.save_business_post(uuid, uuid, jsonb, integer), public.set_business_post_status(uuid, uuid, text),
  public.list_org_posts(uuid), public.remove_post_media(uuid, uuid), public.report_business_post(uuid, public.report_reason, text),
  public.admin_list_posts(text), public.admin_moderate_post(uuid, text, text) to authenticated;
grant execute on function public.service_register_post_media(uuid, uuid, uuid, text, text, bigint, text, text, text),
  public.service_claim_post_scans(integer), public.service_finish_post_scan(uuid, text, text), public.service_list_post_purges(integer),
  public.service_complete_post_purge(text) to service_role;
