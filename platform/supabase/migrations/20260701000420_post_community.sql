-- Community feed around business posts (migration 410): likes, comments and replies, saves, follows, a feed, grouped in-app
-- notifications, comment moderation, and virus scanning of post documents (the files visitors download). Pictures and video are not
-- scanned (owner decision, 23 Dec 2026). Additive; all access goes through the functions below.
-- Rollback: supabase/rollback/000420_down.sql (keeps the tables and their rows).

-- ---------------------------------------------------------------- document scanning
alter table public.business_post_media
  add column scan_status text not null default 'not_required' check (scan_status in ('not_required', 'pending', 'clean', 'infected', 'failed')),
  add column scan_engine text,
  add column scan_attempts integer not null default 0,
  add column scan_due_at timestamptz not null default now();
create index business_post_media_scan on public.business_post_media (scan_due_at) where scan_status in ('pending', 'failed');

create function private.mark_post_document() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.scan_status := case when new.kind = 'document' then 'pending' else 'not_required' end;
  return new;
end;
$$;
create trigger business_post_media_mark before insert on public.business_post_media
  for each row execute function private.mark_post_document();
update public.business_post_media set scan_status = 'pending' where kind = 'document';

-- ---------------------------------------------------------------- tables
create table public.business_post_likes (
  post_id uuid not null references public.business_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create table public.business_post_saves (
  post_id uuid not null references public.business_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index business_post_saves_user on public.business_post_saves (user_id, created_at desc);
create table public.business_follows (
  org_id uuid not null references public.organisations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index business_follows_user on public.business_follows (user_id);
create table public.business_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.business_posts (id) on delete cascade,
  parent_id uuid references public.business_post_comments (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The business the person commented as; only its public page is ever shown, never the person.
  as_org uuid references public.organisations (id) on delete set null,
  body text not null check (char_length(body) <= 1000),
  deleted boolean not null default false,
  hidden boolean not null default false,
  hidden_reason text check (char_length(hidden_reason) <= 1000),
  edited_at timestamptz,
  created_at timestamptz not null default now()
);
create index business_post_comments_post on public.business_post_comments (post_id, created_at);
create index business_post_comments_parent on public.business_post_comments (parent_id) where parent_id is not null;
create table public.business_post_comment_reports (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.business_post_comments (id) on delete cascade,
  reporter_user_id uuid not null references auth.users (id) on delete cascade,
  reason public.report_reason not null,
  status text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  handled_by uuid references auth.users (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index business_post_comment_reports_once on public.business_post_comment_reports (comment_id, reporter_user_id)
  where status = 'open';

alter table public.business_post_likes enable row level security;
alter table public.business_post_saves enable row level security;
alter table public.business_follows enable row level security;
alter table public.business_post_comments enable row level security;
alter table public.business_post_comment_reports enable row level security;
create policy business_post_likes_read on public.business_post_likes for select to authenticated using (user_id = (select auth.uid()));
create policy business_post_saves_read on public.business_post_saves for select to authenticated using (user_id = (select auth.uid()));
create policy business_follows_read on public.business_follows for select to authenticated using (user_id = (select auth.uid()));
create policy business_post_comments_read on public.business_post_comments for select to authenticated using (user_id = (select auth.uid()));
create policy business_post_comment_reports_read on public.business_post_comment_reports for select to authenticated
  using (private.has_platform_permission('listing:review'));
revoke all on public.business_post_likes, public.business_post_saves, public.business_follows, public.business_post_comments,
  public.business_post_comment_reports from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- visibility (documents appear only once scanned clean)
create or replace function private.post_public(p public.business_posts) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.status = 'published' and not p.hidden
    and (p.body <> '' or p.link_url is not null or exists (
      select 1 from public.business_post_media m where m.post_id = p.id and m.scan_status in ('not_required', 'clean')))
    and exists (select 1 from public.business_listings l join public.organisations o on o.id = l.org_id
                where l.org_id = p.org_id and l.live_status = 'published' and o.status = 'active')
$$;

create or replace function private.post_json(p public.business_posts, p_owner boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'body', p.body, 'link_url', p.link_url, 'pinned', p.pinned, 'published_at', p.published_at,
      'updated_at', p.updated_at,
      'media', coalesce((select jsonb_agg(
          jsonb_build_object('id', m.id, 'kind', m.kind, 'mime_type', m.mime_type, 'size_bytes', m.size_bytes, 'file_name', m.file_name,
            'caption', m.caption)
          || case when p_owner then jsonb_build_object('scan_status', m.scan_status) else '{}'::jsonb end
          order by m.position, m.created_at)
        from public.business_post_media m where m.post_id = p.id and (p_owner or m.scan_status in ('not_required', 'clean'))), '[]'::jsonb))
    || case when p_owner then jsonb_build_object('status', p.status, 'hidden', p.hidden, 'hidden_reason', p.hidden_reason,
         'version', p.version, 'created_at', p.created_at) else '{}'::jsonb end
$$;

create or replace function public.get_public_posts(p_slug text, p_limit integer default 10, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  select l.org_id into v_org from public.business_listings l join public.organisations o on o.id = l.org_id
  where l.slug = p_slug and l.live_status = 'published' and o.status = 'active';
  if v_org is null then perform private.raise_error('not_found'); end if;
  return jsonb_build_object(
    'business', private.post_business(v_org),
    'total', (select count(*) from public.business_posts p where p.org_id = v_org and private.post_public(p)),
    'posts', coalesce((select jsonb_agg(private.post_json(x, false) order by x.pinned desc, x.published_at desc)
                       from (select * from public.business_posts p where p.org_id = v_org and private.post_public(p)
                             order by p.pinned desc, p.published_at desc
                             limit least(greatest(coalesce(p_limit, 10), 1), 30) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb));
end;
$$;

create or replace function public.get_post_media_access(p_media uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  m public.business_post_media;
  p public.business_posts;
begin
  select * into m from public.business_post_media where id = p_media;
  if m.id is null or m.scan_status = 'infected' then perform private.raise_error('not_found'); end if;
  select * into p from public.business_posts where id = m.post_id;
  if not (m.scan_status in ('not_required', 'clean') and private.post_public(p))
     and not (auth.uid() is not null and private.is_member(m.org_id)) then
    -- A reviewer opens only what the public could be served.
    if not (auth.uid() is not null and m.scan_status in ('not_required', 'clean') and private.has_platform_permission('listing:review')) then
      perform private.raise_error('not_found');
    end if;
  end if;
  return jsonb_build_object('storage_path', m.storage_path, 'mime_type', m.mime_type, 'file_name', m.file_name, 'kind', m.kind);
end;
$$;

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
    update public.business_post_media set scan_status = 'clean', scan_engine = left(p_engine, 120) where id = p_id and kind = 'document';
  elsif p_result = 'infected' then
    update public.business_post_media set scan_status = 'infected', scan_engine = left(p_engine, 120) where id = p_id;
    insert into public.business_post_purges (storage_path) select storage_path from public.business_post_media where id = p_id
      on conflict do nothing;
  else
    update public.business_post_media set scan_status = 'failed', scan_due_at = now() + interval '2 minutes' where id = p_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------- notifications (in the app only; grouped while unread)
create or replace function private.enqueue_notification_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind like 'gov.%' or new.kind in ('news_reminder', 'news_match') then return new; end if;
  if new.kind like 'post.%' or new.kind = 'business.followed' then return new; end if;
  if new.kind ~ '^(verification|supplier|product)\.(file_rejected|file_replace|scan_delayed|scan_stuck)$' then return new; end if;
  insert into private.notification_email_queue (notification_id, status, last_error)
  select new.id,
         case when exists (select 1 from public.email_preferences p where p.user_id = new.user_id and not p.transactional) then 'skipped' else 'pending' end,
         case when exists (select 1 from public.email_preferences p where p.user_id = new.user_id and not p.transactional) then 'opted_out' end
  on conflict (notification_id) do nothing;
  return new;
end;
$$;

create function private.notify_social(p_user uuid, p_org uuid, p_kind text, p_entity_type text, p_entity_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or p_user = auth.uid() then return; end if;
  update public.notifications set created_at = now()
  where user_id = p_user and kind = p_kind and entity_type = p_entity_type and entity_id = p_entity_id and read_at is null;
  if not found then
    insert into public.notifications (user_id, org_id, kind, entity_type, entity_id) values (p_user, p_org, p_kind, p_entity_type, p_entity_id);
  end if;
end;
$$;

create function private.notify_social_team(p_org uuid, p_kind text, p_entity_type text, p_entity_id text)
returns void language sql security definer set search_path = '' as $$
  select private.notify_social(x.user_id, p_org, p_kind, p_entity_type, p_entity_id)
  from (select distinct m.user_id from public.memberships m
        join public.role_permissions rp on rp.role = m.role and rp.permission = 'listing:publish'
        where m.org_id = p_org and m.status = 'active') x
$$;

-- ---------------------------------------------------------------- helpers
create function private.require_person() returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  perform private.require_consent();
  return v_user;
end;
$$;

create function private.public_post_or_fail(p_post uuid) returns public.business_posts
language plpgsql stable security definer set search_path = '' as $$
declare p public.business_posts;
begin
  select * into p from public.business_posts where id = p_post;
  if p.id is null or not private.post_public(p) then perform private.raise_error('not_found'); end if;
  return p;
end;
$$;

-- The public business a person speaks for: the post's own business when they belong to it, else their first published one.
create function private.comment_identity(p_user uuid, p_post_org uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.org_id from public.memberships m
  join public.organisations o on o.id = m.org_id and o.status = 'active' and o.type = 'business'
  join public.business_listings l on l.org_id = m.org_id and l.live_status = 'published'
  where m.user_id = p_user and m.status = 'active'
  order by (m.org_id = p_post_org) desc, o.created_at limit 1
$$;

create function private.clean_comment(p_body text) returns text language plpgsql security definer set search_path = '' as $$
declare v text := btrim(replace(coalesce(p_body, ''), E'\r', ''));
begin
  if v = '' then perform private.raise_error('invalid', 'comment_empty'); end if;
  if char_length(v) > 1000 or v ~ '[\x01-\x08\x0b\x0c\x0e-\x1f]' then perform private.raise_error('invalid', 'comment_too_long'); end if;
  if (select count(*) from regexp_matches(v, 'https?://', 'gi')) > 2 then perform private.raise_error('invalid', 'post_too_many_links'); end if;
  return v;
end;
$$;

-- ---------------------------------------------------------------- reading
create function public.get_post_social(p_posts uuid[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(p.id, jsonb_build_object(
      'likes', (select count(*) from public.business_post_likes x where x.post_id = p.id),
      'comments', (select count(*) from public.business_post_comments c where c.post_id = p.id and not c.deleted and not c.hidden),
      'liked', exists (select 1 from public.business_post_likes x where x.post_id = p.id and x.user_id = auth.uid()),
      'saved', exists (select 1 from public.business_post_saves x where x.post_id = p.id and x.user_id = auth.uid()),
      'own', auth.uid() is not null and private.is_member(p.org_id))), '{}'::jsonb)
  from public.business_posts p where p.id = any (p_posts[1:60]) and private.post_public(p)
$$;

create function public.get_post_comments(p_post uuid, p_limit integer default 20, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p public.business_posts := private.public_post_or_fail(p_post);
  v_user uuid := auth.uid();
  v_team boolean := auth.uid() is not null and private.has_permission(p.org_id, 'listing:publish');
begin
  return jsonb_build_object(
    'total', (select count(*) from public.business_post_comments c where c.post_id = p.id and c.parent_id is null and not c.hidden
                and (not c.deleted or exists (select 1 from public.business_post_comments r where r.parent_id = c.id and not r.deleted and not r.hidden))),
    'comments', coalesce((
      with shown as (
        select c.* from public.business_post_comments c
        where c.post_id = p.id and c.parent_id is null and not c.hidden
          and (not c.deleted or exists (select 1 from public.business_post_comments r where r.parent_id = c.id and not r.deleted and not r.hidden))
        order by c.created_at desc limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0)),
      wanted as (
        select s.* from shown s
        union all
        select r.* from public.business_post_comments r join shown s on r.parent_id = s.id where not r.deleted and not r.hidden)
      select jsonb_agg(jsonb_build_object(
          'id', w.id, 'parent_id', w.parent_id, 'body', case when w.deleted then '' else w.body end, 'deleted', w.deleted,
          'created_at', w.created_at, 'edited', w.edited_at is not null,
          'author', case when w.deleted then null else
            (select jsonb_build_object('name', l.live_name, 'slug', l.slug,
                'logo_id', (select x.id from public.business_listing_media x where x.org_id = l.org_id and x.kind = 'logo' and x.state = 'live'))
             from public.business_listings l where l.org_id = w.as_org and l.live_status = 'published') end,
          'mine', coalesce(w.user_id = v_user, false), 'can_delete', coalesce(w.user_id = v_user, false) or v_team)
        order by w.created_at)
      from wanted w), '[]'::jsonb));
end;
$$;

create function public.get_post_feed(p_filter text default 'latest', p_limit integer default 10, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if p_filter not in ('latest', 'following', 'saved') then perform private.raise_error('invalid', 'invalid_data'); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('business', private.post_business(x.org_id), 'post', private.post_json(x, false))
                     order by x.published_at desc)
    from (select p.* from public.business_posts p
          where private.post_public(p) and case p_filter
              when 'following' then exists (select 1 from public.business_follows f where f.org_id = p.org_id and f.user_id = v_user)
              when 'saved' then exists (select 1 from public.business_post_saves s where s.post_id = p.id and s.user_id = v_user)
              else true end
          order by p.published_at desc
          limit least(greatest(coalesce(p_limit, 10), 1), 30) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb);
end;
$$;

create function public.get_business_follow(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  select l.org_id into v_org from public.business_listings l join public.organisations o on o.id = l.org_id
  where l.slug = p_slug and l.live_status = 'published' and o.status = 'active';
  if v_org is null then perform private.raise_error('not_found'); end if;
  return jsonb_build_object(
    'followers', (select count(*) from public.business_follows f where f.org_id = v_org),
    'following', exists (select 1 from public.business_follows f where f.org_id = v_org and f.user_id = auth.uid()),
    'own', auth.uid() is not null and private.is_member(v_org));
end;
$$;

-- ---------------------------------------------------------------- actions
create function public.set_business_follow(p_slug text, p_follow boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_person();
  v_org uuid;
begin
  select l.org_id into v_org from public.business_listings l join public.organisations o on o.id = l.org_id
  where l.slug = p_slug and l.live_status = 'published' and o.status = 'active';
  if v_org is null then perform private.raise_error('not_found'); end if;
  if private.is_member(v_org) then perform private.raise_error('forbidden'); end if;
  perform private.check_rate_limit('follow:' || v_user, 60, interval '1 hour');
  if p_follow then
    insert into public.business_follows (org_id, user_id) values (v_org, v_user) on conflict do nothing;
    if found then perform private.notify_social_team(v_org, 'business.followed', 'business_follow', v_org::text); end if;
  else
    delete from public.business_follows where org_id = v_org and user_id = v_user;
  end if;
end;
$$;

create function public.set_post_like(p_post uuid, p_like boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_person();
  p public.business_posts := private.public_post_or_fail(p_post);
begin
  perform private.check_rate_limit('post_like:' || v_user, 300, interval '1 hour');
  if p_like then
    insert into public.business_post_likes (post_id, user_id) values (p.id, v_user) on conflict do nothing;
    if found and not private.is_member(p.org_id) then perform private.notify_social_team(p.org_id, 'post.liked', 'business_post', p.id::text); end if;
  else
    delete from public.business_post_likes where post_id = p.id and user_id = v_user;
  end if;
end;
$$;

create function public.set_post_save(p_post uuid, p_save boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := private.require_person();
begin
  perform private.check_rate_limit('post_keep:' || v_user, 300, interval '1 hour');
  if p_save then
    perform private.public_post_or_fail(p_post);
    insert into public.business_post_saves (post_id, user_id) values (p_post, v_user) on conflict do nothing;
  else
    delete from public.business_post_saves where post_id = p_post and user_id = v_user;
  end if;
end;
$$;

create function public.add_post_comment(p_post uuid, p_parent uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_person();
  p public.business_posts := private.public_post_or_fail(p_post);
  v_body text := private.clean_comment(p_body);
  parent public.business_post_comments;
  v_id uuid;
begin
  perform private.check_rate_limit('post_comment:' || v_user, 30, interval '1 hour');
  if p_parent is not null then
    select * into parent from public.business_post_comments where id = p_parent and post_id = p.id and not deleted and not hidden;
    if parent.id is null then perform private.raise_error('not_found'); end if;
    -- One level of replies: a reply to a reply joins the same thread.
    if parent.parent_id is not null then p_parent := parent.parent_id; end if;
  end if;
  if exists (select 1 from public.business_post_comments c where c.post_id = p.id and c.user_id = v_user and c.body = v_body
             and not c.deleted and c.created_at > now() - interval '1 minute') then
    perform private.raise_error('conflict', 'comment_duplicate');
  end if;
  insert into public.business_post_comments (post_id, parent_id, user_id, as_org, body)
  values (p.id, p_parent, v_user, private.comment_identity(v_user, p.org_id), v_body) returning id into v_id;
  if parent.id is not null then
    perform private.notify_social(parent.user_id, null, 'post.replied', 'business_post', p.id::text);
  end if;
  if not private.is_member(p.org_id) then
    perform private.notify_social_team(p.org_id, 'post.commented', 'business_post', p.id::text);
  end if;
  return jsonb_build_object('id', v_id);
end;
$$;

create function public.edit_post_comment(p_comment uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_person();
  v_body text := private.clean_comment(p_body);
  c public.business_post_comments;
begin
  select * into c from public.business_post_comments where id = p_comment and not deleted and not hidden for update;
  if c.id is null then perform private.raise_error('not_found'); end if;
  if c.user_id <> v_user then perform private.raise_error('forbidden'); end if;
  perform private.public_post_or_fail(c.post_id);
  perform private.check_rate_limit('post_comment_edit:' || v_user, 60, interval '1 hour');
  update public.business_post_comments set body = v_body, edited_at = now() where id = c.id;
end;
$$;

create function public.delete_post_comment(p_comment uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_person();
  c public.business_post_comments;
  v_org uuid;
begin
  select * into c from public.business_post_comments where id = p_comment and not deleted for update;
  if c.id is null then perform private.raise_error('not_found'); end if;
  select org_id into v_org from public.business_posts where id = c.post_id;
  if c.user_id <> v_user and not private.has_permission(v_org, 'listing:publish') then perform private.raise_error('forbidden'); end if;
  update public.business_post_comments set deleted = true, body = '' where id = c.id;
  perform private.write_audit('post.comment_deleted', v_org, 'business_post', c.post_id::text, '{}'::jsonb);
end;
$$;

create function public.report_post_comment(p_comment uuid, p_reason public.report_reason)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_person();
  c public.business_post_comments;
begin
  perform private.check_rate_limit('post_report:' || v_user, 10, interval '1 hour');
  select * into c from public.business_post_comments where id = p_comment and not deleted and not hidden;
  if c.id is null then perform private.raise_error('not_found'); end if;
  perform private.public_post_or_fail(c.post_id);
  if c.user_id = v_user then perform private.raise_error('forbidden'); end if;
  insert into public.business_post_comment_reports (comment_id, reporter_user_id, reason) values (c.id, v_user, p_reason)
  on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------- moderation of comments
create function public.admin_list_post_comments(p_filter text default 'reported')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_platform_permission('listing:review') then perform private.raise_error('forbidden'); end if;
  if p_filter not in ('reported', 'hidden') then perform private.raise_error('invalid', 'invalid_data'); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'post_id', c.post_id, 'body', c.body, 'created_at', c.created_at, 'hidden', c.hidden,
        'hidden_reason', c.hidden_reason, 'business', private.post_business(p.org_id),
        'author', (select l.live_name from public.business_listings l where l.org_id = c.as_org),
        'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', r.reason, 'created_at', r.created_at) order by r.created_at)
                             from public.business_post_comment_reports r where r.comment_id = c.id and r.status = 'open'), '[]'::jsonb))
      order by c.created_at desc)
    from (select * from public.business_post_comments c where not c.deleted and case p_filter
            when 'hidden' then c.hidden
            else exists (select 1 from public.business_post_comment_reports r where r.comment_id = c.id and r.status = 'open') end
          order by c.created_at desc limit 100) c
    join public.business_posts p on p.id = c.post_id), '[]'::jsonb);
end;
$$;

create function public.admin_moderate_post_comment(p_comment uuid, p_action text, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
  c public.business_post_comments;
  v_org uuid;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_platform_permission('listing:review') then perform private.raise_error('forbidden'); end if;
  select * into c from public.business_post_comments where id = p_comment and not deleted for update;
  if c.id is null then perform private.raise_error('not_found'); end if;
  select org_id into v_org from public.business_posts where id = c.post_id;
  if c.user_id = v_user or private.is_member(v_org) then perform private.raise_error('forbidden', 'conflict_of_interest'); end if;
  if p_action = 'hide' then
    if char_length(v_reason) < 5 or char_length(v_reason) > 1000 then perform private.raise_error('invalid', 'reason_required'); end if;
    update public.business_post_comments set hidden = true, hidden_reason = v_reason where id = c.id;
    update public.business_post_comment_reports set status = 'actioned', handled_by = v_user, handled_at = now() where comment_id = c.id and status = 'open';
  elsif p_action = 'restore' then
    update public.business_post_comments set hidden = false, hidden_reason = null where id = c.id;
  elsif p_action = 'dismiss' then
    update public.business_post_comment_reports set status = 'dismissed', handled_by = v_user, handled_at = now() where comment_id = c.id and status = 'open';
  else
    perform private.raise_error('invalid', 'invalid_data');
  end if;
  perform private.write_audit('post.comment_' || p_action, v_org, 'business_post', c.post_id::text, '{}'::jsonb);
end;
$$;

-- ---------------------------------------------------------------- grants
revoke all on function private.mark_post_document(), private.notify_social(uuid, uuid, text, text, text),
  private.notify_social_team(uuid, text, text, text), private.require_person(), private.public_post_or_fail(uuid),
  private.comment_identity(uuid, uuid), private.clean_comment(text)
  from public, anon, authenticated, service_role;
revoke all on function public.service_claim_post_scans(integer), public.service_finish_post_scan(uuid, text, text),
  public.get_post_social(uuid[]), public.get_post_comments(uuid, integer, integer), public.get_post_feed(text, integer, integer),
  public.get_business_follow(text), public.set_business_follow(text, boolean), public.set_post_like(uuid, boolean),
  public.set_post_save(uuid, boolean), public.add_post_comment(uuid, uuid, text), public.edit_post_comment(uuid, text),
  public.delete_post_comment(uuid), public.report_post_comment(uuid, public.report_reason), public.admin_list_post_comments(text),
  public.admin_moderate_post_comment(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_post_social(uuid[]), public.get_post_comments(uuid, integer, integer), public.get_business_follow(text)
  to anon, authenticated;
grant execute on function public.get_post_feed(text, integer, integer), public.set_business_follow(text, boolean),
  public.set_post_like(uuid, boolean), public.set_post_save(uuid, boolean), public.add_post_comment(uuid, uuid, text),
  public.edit_post_comment(uuid, text), public.delete_post_comment(uuid), public.report_post_comment(uuid, public.report_reason),
  public.admin_list_post_comments(text), public.admin_moderate_post_comment(uuid, text, text) to authenticated;
grant execute on function public.service_claim_post_scans(integer), public.service_finish_post_scan(uuid, text, text) to service_role;
