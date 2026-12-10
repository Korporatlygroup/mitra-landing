-- Insights hub, second step: article media, video, event details, reader marks (useful, remind, checklist), reports of wrong
-- information, "most read" and in-app reminders. Additive; programme facts still come only from the programme record.

alter table public.news_posts drop constraint news_posts_cover_path_check;
alter table public.news_posts
  -- "-w" marks a cover that also has a small "-s" copy beside it.
  add constraint news_posts_cover_path_check check (cover_path ~ '^[a-f0-9-]{36}(-w)?\.(jpg|png|webp)$'),
  add column cover_alt text check (char_length(cover_alt) <= 200),
  add column cover_caption text check (char_length(cover_caption) <= 200),
  add column cover_credit text check (char_length(cover_credit) <= 160),
  add column video_id text check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  add column event_starts_on date,
  add column event_ends_on date,
  add column event_venue text check (char_length(event_venue) <= 200),
  add column event_organiser text check (char_length(event_organiser) <= 120),
  add column event_fee text check (char_length(event_fee) <= 80),
  add column event_url text check (event_url ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:443)?(/[^[:space:]<>"]*)?$' and char_length(event_url) <= 500),
  add constraint news_posts_event_order check (event_ends_on is null or (event_starts_on is not null and event_ends_on >= event_starts_on));

create table public.news_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.news_posts (id) on delete cascade,
  kind text not null check (kind in ('image', 'document')),
  path text not null unique check (path ~ '^[a-f0-9-]{36}\.(jpg|png|webp|pdf)$'),
  alt text check (char_length(alt) <= 200),
  caption text check (char_length(caption) <= 200),
  credit text check (char_length(credit) <= 160),
  label text check (char_length(label) <= 120),
  position integer not null default 1,
  created_at timestamptz not null default now(),
  check (kind <> 'image' or (path !~ '\.pdf$' and coalesce(char_length(btrim(alt)), 0) >= 3)),
  check (kind <> 'document' or (path ~ '\.pdf$' and coalesce(char_length(btrim(label)), 0) >= 3))
);
create index news_media_post on public.news_media (post_id, position);
alter table public.news_media enable row level security;
create policy news_media_staff on public.news_media for select to authenticated using (private.has_platform_permission('content:edit'));
revoke all on public.news_media from public, anon;
grant select on public.news_media to authenticated;

-- A person's own marks on an article. Feedback only reorders what that person sees; it never changes eligibility.
create table public.news_marks (
  user_id uuid not null references auth.users (id) on delete cascade,
  post_id uuid not null references public.news_posts (id) on delete cascade,
  useful boolean,
  remind boolean not null default false,
  reminded_at timestamptz,
  checked smallint[] not null default '{}' check (cardinality(checked) <= 40),
  updated_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index news_marks_post on public.news_marks (post_id);
create index news_marks_remind on public.news_marks (post_id) where remind and reminded_at is null;
alter table public.news_marks enable row level security;
create policy news_marks_own on public.news_marks for select to authenticated using (user_id = auth.uid());
revoke all on public.news_marks from public, anon;
grant select on public.news_marks to authenticated;

create table public.news_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.news_posts (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  reason text not null check (reason in ('outdated', 'incorrect', 'broken_link', 'other')),
  detail text check (char_length(detail) <= 600),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null
);
create unique index news_reports_one_open on public.news_reports (post_id, user_id) where resolved_at is null;
alter table public.news_reports enable row level security;
create policy news_reports_staff on public.news_reports for select to authenticated using (private.has_platform_permission('content:edit'));
revoke all on public.news_reports from public, anon;
grant select on public.news_reports to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('insight-files', 'insight-files', true, 5242880, array['application/pdf'])
on conflict (id) do nothing;

-- Reminders stay inside the application: they never join the email queue.
create or replace function private.enqueue_notification_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind like 'gov.%' or new.kind = 'news_reminder' then return new; end if;
  insert into private.notification_email_queue (notification_id, status, last_error)
  select new.id,
         case when exists (select 1 from public.email_preferences p where p.user_id = new.user_id and not p.transactional) then 'skipped' else 'pending' end,
         case when exists (select 1 from public.email_preferences p where p.user_id = new.user_id and not p.transactional) then 'opted_out' end
  on conflict (notification_id) do nothing;
  return new;
end;
$$;

-- Changing what the public already sees needs the publish permission, for media as for text.
create function private.assert_news_media_change(p_post uuid) returns void
language plpgsql volatile security definer set search_path = '' as
$$
declare v_status text;
begin
  perform private.assert_news_staff();
  select status into v_status from public.news_posts where id = p_post for update;
  if v_status is null then perform private.raise_error('not_found'); end if;
  if v_status = 'published' and not private.has_platform_permission('programme:publish') then perform private.raise_error('forbidden'); end if;
end;
$$;

create function public.admin_news_media_add(p_post uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare v_id uuid;
begin
  perform private.assert_news_media_change(p_post);
  if (select count(*) from public.news_media where post_id = p_post) >= 12 then perform private.raise_error('invalid', 'too_many_files'); end if;
  insert into public.news_media (post_id, kind, path, alt, caption, credit, label, position)
  values (p_post, p_data ->> 'kind', p_data ->> 'path', nullif(btrim(p_data ->> 'alt'), ''), nullif(btrim(p_data ->> 'caption'), ''),
    nullif(btrim(p_data ->> 'credit'), ''), nullif(btrim(p_data ->> 'label'), ''),
    coalesce((select max(position) from public.news_media where post_id = p_post), 0) + 1)
  returning id into v_id;
  update public.news_posts set updated_at = now() where id = p_post;
  perform private.write_audit('news.media_added', null, 'news_post', p_post::text, jsonb_build_object('kind', p_data ->> 'kind'));
  return v_id;
exception when check_violation then
  perform private.raise_error('invalid', 'invalid_data');
end;
$$;

create function public.admin_news_media_remove(p_post uuid, p_media uuid) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare m public.news_media;
begin
  perform private.assert_news_media_change(p_post);
  delete from public.news_media where id = p_media and post_id = p_post returning * into m;
  if m.id is null then perform private.raise_error('not_found'); end if;
  update public.news_posts set updated_at = now() where id = p_post;
  perform private.write_audit('news.media_removed', null, 'news_post', p_post::text, jsonb_build_object('kind', m.kind));
  return jsonb_build_object('kind', m.kind, 'path', m.path);
end;
$$;

-- Cover description, video and event details. Does not change the version; the news guard still applies.
create function public.admin_insight_extra_save(p_id uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  perform private.assert_news_staff();
  update public.news_posts set
    cover_alt = nullif(btrim(coalesce(p_data ->> 'cover_alt', '')), ''),
    cover_caption = nullif(btrim(coalesce(p_data ->> 'cover_caption', '')), ''),
    cover_credit = nullif(btrim(coalesce(p_data ->> 'cover_credit', '')), ''),
    video_id = nullif(p_data ->> 'video_id', ''),
    event_starts_on = nullif(p_data ->> 'event_starts_on', '')::date,
    event_ends_on = nullif(p_data ->> 'event_ends_on', '')::date,
    event_venue = nullif(btrim(coalesce(p_data ->> 'event_venue', '')), ''),
    event_organiser = nullif(btrim(coalesce(p_data ->> 'event_organiser', '')), ''),
    event_fee = nullif(btrim(coalesce(p_data ->> 'event_fee', '')), ''),
    event_url = nullif(btrim(coalesce(p_data ->> 'event_url', '')), ''),
    updated_at = now()
  where id = p_id;
  if not found then perform private.raise_error('not_found'); end if;
exception when check_violation or invalid_text_representation or datetime_field_overflow or invalid_datetime_format then
  perform private.raise_error('invalid', 'invalid_data');
end;
$$;

-- Everything the article page shows beyond insight_get, plus the signed-in reader's own marks.
create function public.insight_extra(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare n public.news_posts;
begin
  select * into n from public.news_posts where id = p_id;
  -- Staff may look at a draft (the preview); everyone else only at what is public.
  if n.id is null or not (private.news_visible(n) or private.has_platform_permission('content:edit')) then perform private.raise_error('not_found'); end if;
  return jsonb_build_object('cover_alt', n.cover_alt, 'cover_caption', n.cover_caption, 'cover_credit', n.cover_credit, 'video_id', n.video_id,
    'event_starts_on', n.event_starts_on, 'event_ends_on', n.event_ends_on, 'event_venue', n.event_venue, 'event_organiser', n.event_organiser,
    'event_fee', n.event_fee, 'event_url', n.event_url,
    'media', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'path', m.path, 'alt', m.alt, 'caption', m.caption,
      'credit', m.credit, 'label', m.label) order by m.position) from public.news_media m where m.post_id = n.id), '[]'::jsonb),
    'mark', (select jsonb_build_object('useful', k.useful, 'remind', k.remind, 'checked', to_jsonb(k.checked)) from public.news_marks k
      where k.post_id = n.id and k.user_id = auth.uid()));
end;
$$;

create function public.news_mark(p_post uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as
$$
declare n public.news_posts;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  select * into n from public.news_posts where id = p_post;
  if n.id is null or not private.news_visible(n) then perform private.raise_error('not_found'); end if;
  insert into public.news_marks (user_id, post_id) values (auth.uid(), p_post) on conflict do nothing;
  update public.news_marks set
    useful = case when p_data ? 'useful' then (p_data ->> 'useful')::boolean else useful end,
    remind = coalesce((p_data ->> 'remind')::boolean, remind),
    reminded_at = case when p_data ? 'remind' then null else reminded_at end,
    checked = case when p_data ? 'checked' then array(select x::smallint from jsonb_array_elements_text(p_data -> 'checked') x limit 40) else checked end,
    updated_at = now()
  where user_id = auth.uid() and post_id = p_post;
exception when invalid_text_representation or numeric_value_out_of_range then
  perform private.raise_error('invalid', 'invalid_data');
end;
$$;

-- What the signed-in reader marked: used to order their feed and to list their reminders.
create function public.news_my_marks() returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  return coalesce((select jsonb_agg(jsonb_build_object('post_id', k.post_id, 'useful', k.useful, 'remind', k.remind, 'category', n.category,
      'slug', n.slug, 'title', n.title, 'on', coalesce(n.event_starts_on, n.deadline_on)) order by coalesce(n.event_starts_on, n.deadline_on))
    from public.news_marks k join public.news_posts n on n.id = k.post_id where k.user_id = auth.uid() and private.news_visible(n)), '[]'::jsonb);
end;
$$;

create function public.news_report(p_post uuid, p_reason text, p_detail text) returns void
language plpgsql security definer set search_path = '' as
$$
declare n public.news_posts;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  select * into n from public.news_posts where id = p_post;
  if n.id is null or not private.news_visible(n) then perform private.raise_error('not_found'); end if;
  if (select count(*) from public.news_reports where user_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    perform private.raise_error('rate_limited');
  end if;
  insert into public.news_reports (post_id, user_id, reason, detail) values (p_post, auth.uid(), p_reason, nullif(btrim(coalesce(p_detail, '')), ''))
  on conflict (post_id, user_id) where resolved_at is null do update set reason = excluded.reason, detail = excluded.detail;
exception when check_violation then
  perform private.raise_error('invalid', 'invalid_data');
end;
$$;

create function public.admin_news_feedback(p_post uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
begin
  perform private.assert_news_staff();
  return jsonb_build_object(
    'useful', (select count(*) from public.news_marks where post_id = p_post and useful),
    'not_relevant', (select count(*) from public.news_marks where post_id = p_post and not useful),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'detail', r.detail, 'at', r.created_at) order by r.created_at desc)
      from public.news_reports r where r.post_id = p_post and r.resolved_at is null), '[]'::jsonb));
end;
$$;

create function public.admin_news_report_resolve(p_report uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare v_post uuid;
begin
  perform private.assert_news_staff();
  update public.news_reports set resolved_at = now(), resolved_by = auth.uid() where id = p_report and resolved_at is null returning post_id into v_post;
  if v_post is null then perform private.raise_error('not_found'); end if;
  perform private.write_audit('news.report_resolved', null, 'news_post', v_post::text, '{}'::jsonb);
end;
$$;

-- Card details that the existing list functions do not carry, for the posts given.
create function public.insights_card_meta(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select coalesce(jsonb_object_agg(n.id, jsonb_build_object('event_starts_on', n.event_starts_on, 'event_ends_on', n.event_ends_on, 'event_venue', n.event_venue, 'video', n.video_id is not null)), '{}'::jsonb)
  from public.news_posts n where n.id = any (p_ids[1:100]) and private.news_visible(n);
$$;

-- Dated items still ahead: events by their start, everything else by its closing date.
create function public.insights_upcoming(p_language text, p_limit integer) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select coalesce(jsonb_agg(jsonb_build_object('slug', x.slug, 'title', x.title, 'category', x.category, 'on', x.at, 'ends_on', x.event_ends_on,
      'event', x.event_starts_on is not null, 'venue', x.event_venue, 'language', x.language) order by x.at, x.slug), '[]'::jsonb)
  from (select n.slug, n.title, n.category, n.language, n.event_starts_on, n.event_ends_on, n.event_venue,
          case when n.event_starts_on is null then n.deadline_on
               else greatest(n.event_starts_on, least((now() at time zone 'Asia/Kuala_Lumpur')::date, coalesce(n.event_ends_on, n.event_starts_on))) end at
        from public.news_posts n
        where private.news_visible(n) and (p_language is null or n.language = p_language)
          and coalesce(n.event_ends_on, n.event_starts_on, n.deadline_on) >= (now() at time zone 'Asia/Kuala_Lumpur')::date
        order by at, n.slug limit least(greatest(coalesce(p_limit, 6), 1), 60)) x;
$$;

-- Most read in the last fortnight, only where there is enough real reading to mean something. No numbers are shown.
create function public.insights_trending(p_language text, p_limit integer) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select coalesce(jsonb_agg(jsonb_build_object('slug', x.slug, 'title', x.title, 'category', x.category, 'cover_path', x.cover_path, 'language', x.language) order by x.views desc, x.slug), '[]'::jsonb)
  from (select n.slug, n.title, n.category, n.cover_path, n.language, sum(s.total) views
        from public.content_stats s join public.news_posts n on n.id = s.post_id
        where s.metric = 'view' and s.day > current_date - 14 and private.news_visible(n) and (p_language is null or n.language = p_language)
        group by n.id having sum(s.total) >= 5
        order by views desc, n.slug limit least(greatest(coalesce(p_limit, 4), 1), 10)) x;
$$;

-- In-app reminder three days before the date, once.
create function public.news_send_reminders() returns integer
language plpgsql security definer set search_path = '' as
$$
declare v_count integer;
begin
  with due as (
    update public.news_marks k set reminded_at = now()
    from public.news_posts n
    where n.id = k.post_id and k.remind and k.reminded_at is null and private.news_visible(n)
      and coalesce(n.event_starts_on, n.deadline_on) between (now() at time zone 'Asia/Kuala_Lumpur')::date and (now() at time zone 'Asia/Kuala_Lumpur')::date + 3
    returning k.user_id, n.slug
  )
  insert into public.notifications (user_id, kind, entity_type, entity_id) select user_id, 'news_reminder', 'news_post', slug from due;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function private.assert_news_media_change(uuid) from public, anon, authenticated, service_role;
revoke all on function public.admin_news_media_add(uuid, jsonb), public.admin_news_media_remove(uuid, uuid), public.admin_insight_extra_save(uuid, jsonb),
  public.insight_extra(uuid), public.news_mark(uuid, jsonb), public.news_my_marks(), public.news_report(uuid, text, text), public.admin_news_feedback(uuid),
  public.admin_news_report_resolve(uuid), public.insights_card_meta(uuid[]), public.insights_upcoming(text, integer), public.insights_trending(text, integer),
  public.news_send_reminders() from public, anon, authenticated;
grant execute on function public.admin_news_media_add(uuid, jsonb), public.admin_news_media_remove(uuid, uuid), public.admin_insight_extra_save(uuid, jsonb),
  public.news_mark(uuid, jsonb), public.news_my_marks(), public.news_report(uuid, text, text), public.admin_news_feedback(uuid),
  public.admin_news_report_resolve(uuid) to authenticated;
grant execute on function public.insight_extra(uuid), public.insights_card_meta(uuid[]), public.insights_upcoming(text, integer),
  public.insights_trending(text, integer) to anon, authenticated;
grant execute on function public.news_send_reminders() to service_role;

-- A reader who asked to be reminded is reminded again when the date moves.
create function private.news_rearm_reminders() returns trigger
language plpgsql security definer set search_path = '' as
$$
begin
  if new.event_starts_on is distinct from old.event_starts_on or new.deadline_on is distinct from old.deadline_on then
    update public.news_marks set reminded_at = null where post_id = new.id and reminded_at is not null;
  end if;
  return null;
end;
$$;
revoke all on function private.news_rearm_reminders() from public, anon, authenticated;
create trigger news_rearm_reminders after update of event_starts_on, deadline_on on public.news_posts
  for each row execute function private.news_rearm_reminders();
