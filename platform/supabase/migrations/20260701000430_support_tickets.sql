-- Help & Feedback: reports, suggestions and questions from signed-in people, handled by INOK staff as tickets.
-- Additive. Every read and write goes through the functions below; the tables have no direct grants.
-- Emails: a ticket and its emails are saved in one transaction. The delivery job claims them, retries with growing delays, and never
-- sends one twice (one row per ticket, kind and message, plus the provider's idempotency key). Files are private, belong to the person
-- who uploaded them, and can be opened by nobody until the virus scan has recorded them clean.
-- Rollback: supabase/rollback/000430_down.sql (keeps the tables and their rows).

insert into public.role_permissions (role, permission) values ('admin_support', 'support:manage'), ('admin_super', 'support:manage')
on conflict do nothing;

create sequence private.support_ref_seq start 1001;
revoke all on sequence private.support_ref_seq from public, anon, authenticated, service_role;

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique default 'INOK-' || nextval('private.support_ref_seq')::text,
  user_id uuid not null references auth.users (id) on delete cascade,
  org_id uuid references public.organisations (id) on delete set null,
  kind text not null check (kind in ('problem', 'suggestion', 'question', 'complaint')),
  area text not null check (area in ('login', 'profile', 'directory', 'marketplace', 'posts', 'messaging', 'quotations', 'programmes', 'news', 'membership', 'other')),
  subject text not null check (char_length(subject) between 3 and 150),
  description text not null check (char_length(description) between 5 and 5000),
  steps text check (char_length(steps) <= 3000),
  diagnostics jsonb,
  status text not null default 'submitted' check (status in ('submitted', 'under_review', 'in_progress', 'awaiting_user', 'resolved', 'closed')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  assigned_to uuid references auth.users (id) on delete set null,
  client_key uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (user_id, client_key)
);
create index support_tickets_mine on public.support_tickets (user_id, updated_at desc);
create index support_tickets_queue on public.support_tickets (status, updated_at desc);
create index support_tickets_org on public.support_tickets (org_id);
create index support_tickets_assignee on public.support_tickets (assigned_to);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  from_staff boolean not null,
  internal boolean not null default false,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  check (from_staff or not internal)
);
create index support_messages_ticket on public.support_messages (ticket_id, created_at);
create index support_messages_author on public.support_messages (author_id);

-- A file is uploaded while the form is being filled in, so it has no ticket until the form is sent. Unsent files go after a day.
create table public.support_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  ticket_id uuid references public.support_tickets (id) on delete cascade,
  message_id uuid references public.support_messages (id) on delete cascade,
  kind text not null check (kind in ('image', 'video', 'document')),
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes between 1 and 26214400),
  sha256 text not null,
  file_name text not null check (char_length(file_name) between 1 and 160),
  scan_status text not null default 'pending' check (scan_status in ('pending', 'clean', 'infected', 'failed')),
  scan_engine text,
  scan_attempts integer not null default 0,
  scan_due_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index support_files_ticket on public.support_files (ticket_id);
create index support_files_message on public.support_files (message_id);
create index support_files_user on public.support_files (user_id) where ticket_id is null;
create index support_files_scan on public.support_files (scan_due_at) where scan_status in ('pending', 'failed');

create table public.support_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null check (action in ('submitted', 'status', 'priority', 'assigned', 'reopened')),
  from_value text,
  to_value text,
  created_at timestamptz not null default now()
);
create index support_events_ticket on public.support_events (ticket_id, created_at);
create index support_events_actor on public.support_events (actor_id);

create table public.support_emails (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  message_id uuid references public.support_messages (id) on delete cascade,
  kind text not null check (kind in ('tech_new', 'tech_update', 'user_confirm')),
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  last_error text check (char_length(last_error) <= 300),
  provider_id text check (char_length(provider_id) <= 100),
  -- What the provider reported after accepting it (only when its webhook is set up).
  delivery text check (delivery in ('delivered', 'delayed', 'bounced', 'complained')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique nulls not distinct (ticket_id, kind, message_id)
);
create index support_emails_due on public.support_emails (next_attempt_at) where status in ('pending', 'sending');
create index support_emails_message on public.support_emails (message_id);
create index support_emails_provider on public.support_emails (provider_id) where provider_id is not null;

create table public.support_purges (storage_path text primary key, queued_at timestamptz not null default now());

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.support_files enable row level security;
alter table public.support_events enable row level security;
alter table public.support_emails enable row level security;
alter table public.support_purges enable row level security;
create policy support_tickets_read on public.support_tickets for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_platform_permission('support:manage')));
create policy support_messages_read on public.support_messages for select to authenticated
  using ((select private.has_platform_permission('support:manage'))
    or (not internal and exists (select 1 from public.support_tickets k where k.id = ticket_id and k.user_id = (select auth.uid()))));
create policy support_files_read on public.support_files for select to authenticated
  using (user_id = (select auth.uid()) or (ticket_id is not null and (select private.has_platform_permission('support:manage'))));
create policy support_events_read on public.support_events for select to authenticated
  using ((select private.has_platform_permission('support:manage')));
create policy support_emails_read on public.support_emails for select to authenticated
  using ((select private.has_platform_permission('support:manage')));
create policy support_purges_read on public.support_purges for select to authenticated using (false);
revoke all on public.support_tickets, public.support_messages, public.support_files, public.support_events, public.support_emails,
  public.support_purges from public, anon, authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('support-files', 'support-files', false, 26214400, array['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime',
  'application/pdf', 'text/plain', 'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict (id) do nothing;

create function private.queue_support_purge() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.support_purges (storage_path) values (old.storage_path) on conflict do nothing;
  return old;
end;
$$;
create trigger support_files_purge after delete on public.support_files for each row execute function private.queue_support_purge();

-- ---------------------------------------------------------------- helpers
create function private.require_support_staff() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_platform_permission('support:manage') then perform private.raise_error('forbidden'); end if;
  return v_user;
end;
$$;

create function private.support_text(p_value text, p_min integer, p_max integer, p_error text) returns text
language plpgsql immutable security definer set search_path = '' as $$
declare v text := btrim(replace(coalesce(p_value, ''), E'\r', ''));
begin
  if char_length(v) < p_min or char_length(v) > p_max or v ~ '[\x01-\x08\x0b\x0c\x0e-\x1f]' then perform private.raise_error('invalid', p_error); end if;
  return v;
end;
$$;

-- Only these keys are ever stored, as short plain text; anything else the browser sends is dropped. The page has no query and no record ids.
create function private.support_diagnostics(p jsonb) returns jsonb language sql immutable security definer set search_path = '' as $$
  select case when jsonb_typeof(p) = 'object' then nullif((
    select coalesce(jsonb_object_agg(k, case when k = 'page'
        then left(regexp_replace(split_part(split_part(p ->> k, '?', 1), '#', 1), '[0-9a-fA-F]{8}-[0-9a-fA-F-]{27}', ':id', 'g'), 200)
        else left(p ->> k, 200) end), '{}'::jsonb)
    from unnest(array['page', 'browser', 'os', 'device', 'screen', 'language', 'time', 'release', 'error']) k
    where jsonb_typeof(p -> k) = 'string' and btrim(p ->> k) <> ''), '{}'::jsonb) end
$$;

-- Attaches the caller's own, not yet used files.
create function private.support_attach(p_user uuid, p_ticket uuid, p_message uuid, p_files jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[]; v_n integer;
begin
  if p_files is null or jsonb_typeof(p_files) <> 'array' or jsonb_array_length(p_files) = 0 then return; end if;
  if jsonb_array_length(p_files) > 6 then perform private.raise_error('invalid', 'support_too_many_files'); end if;
  begin
    select array_agg(distinct x::uuid) into v_ids from jsonb_array_elements_text(p_files) x;
  exception when invalid_text_representation then
    perform private.raise_error('invalid', 'invalid_data');
  end;
  update public.support_files set ticket_id = p_ticket, message_id = p_message
  where id = any (v_ids) and user_id = p_user and ticket_id is null;
  get diagnostics v_n = row_count;
  if v_n <> cardinality(v_ids) then perform private.raise_error('invalid', 'support_file_missing'); end if;
end;
$$;

create function private.support_files_json(p_ticket uuid, p_message uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'mime_type', f.mime_type, 'size_bytes', f.size_bytes,
      'file_name', f.file_name, 'scan_status', f.scan_status) order by f.created_at), '[]'::jsonb)
  from public.support_files f where f.ticket_id = p_ticket and f.message_id is not distinct from p_message
$$;

create function private.support_event(p_ticket uuid, p_action text, p_from text, p_to text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.support_events (ticket_id, actor_id, action, from_value, to_value) values (p_ticket, auth.uid(), p_action, p_from, p_to);
  perform private.write_audit('support.' || p_action, null, 'support_ticket', p_ticket::text, jsonb_strip_nulls(jsonb_build_object('from', p_from, 'to', p_to)));
end;
$$;

-- ---------------------------------------------------------------- the reporter
create function public.support_submit(p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_key uuid;
  v_org uuid;
  k public.support_tickets;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  begin
    v_key := (p_data ->> 'client_key')::uuid;
    v_org := nullif(p_data ->> 'org_id', '')::uuid;
  exception when invalid_text_representation then
    perform private.raise_error('invalid', 'invalid_data');
  end;
  if v_key is null then perform private.raise_error('invalid', 'invalid_data'); end if;
  -- Sending the same form again (a double tap, a retry after a lost answer) returns the first ticket.
  select * into k from public.support_tickets where user_id = v_user and client_key = v_key;
  if k.id is not null then return jsonb_build_object('id', k.id, 'ref', k.ref); end if;
  perform private.check_rate_limit('support_submit:' || v_user, 10, interval '1 hour');
  if coalesce(p_data ->> 'kind', '') not in ('problem', 'suggestion', 'question', 'complaint')
     or coalesce(p_data ->> 'area', '') not in ('login', 'profile', 'directory', 'marketplace', 'posts', 'messaging', 'quotations', 'programmes', 'news', 'membership', 'other') then
    perform private.raise_error('invalid', 'support_area_required');
  end if;
  if v_org is not null and not private.is_member(v_org) then v_org := null; end if;
  insert into public.support_tickets (user_id, org_id, kind, area, subject, description, steps, diagnostics, client_key)
  values (v_user, v_org, p_data ->> 'kind', p_data ->> 'area',
    private.support_text(regexp_replace(p_data ->> 'subject', '\s+', ' ', 'g'), 3, 150, 'support_subject'),
    private.support_text(p_data ->> 'description', 5, 5000, 'support_description'),
    nullif(private.support_text(p_data ->> 'steps', 0, 3000, 'support_description'), ''),
    private.support_diagnostics(p_data -> 'diagnostics'), v_key)
  on conflict (user_id, client_key) do nothing
  returning * into k;
  if k.id is null then
    select * into k from public.support_tickets where user_id = v_user and client_key = v_key;
    return jsonb_build_object('id', k.id, 'ref', k.ref);
  end if;
  perform private.support_attach(v_user, k.id, null, p_data -> 'files');
  perform private.support_event(k.id, 'submitted', null, k.kind);
  insert into public.support_emails (ticket_id, kind) values (k.id, 'tech_new'), (k.id, 'user_confirm');
  perform private.notify_platform('support:manage', 'support.new', 'support_ticket', k.id::text);
  return jsonb_build_object('id', k.id, 'ref', k.ref);
end;
$$;

create function public.support_my_tickets(p_limit integer default 20, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  return jsonb_build_object(
    'total', (select count(*) from public.support_tickets where user_id = v_user),
    'tickets', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'ref', x.ref, 'kind', x.kind, 'area', x.area, 'subject', x.subject,
        'status', x.status, 'created_at', x.created_at, 'updated_at', x.updated_at) order by x.updated_at desc)
      from (select * from public.support_tickets where user_id = v_user order by updated_at desc
            limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb));
end;
$$;

-- The reporter's view: no internal notes, no priority, no staff names.
create function public.support_ticket(p_ticket uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k public.support_tickets;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  select * into k from public.support_tickets where id = p_ticket and user_id = auth.uid();
  if k.id is null then perform private.raise_error('not_found'); end if;
  return jsonb_build_object('id', k.id, 'ref', k.ref, 'kind', k.kind, 'area', k.area, 'subject', k.subject, 'description', k.description,
    'steps', k.steps, 'diagnostics', k.diagnostics, 'status', k.status, 'created_at', k.created_at, 'updated_at', k.updated_at,
    'files', private.support_files_json(k.id, null),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'from_staff', m.from_staff, 'body', m.body, 'created_at', m.created_at,
        'files', private.support_files_json(k.id, m.id)) order by m.created_at)
      from public.support_messages m where m.ticket_id = k.id and not m.internal), '[]'::jsonb));
end;
$$;

create function public.support_reply(p_ticket uuid, p_body text, p_files jsonb default null, p_reopen boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_message uuid;
  k public.support_tickets;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  select * into k from public.support_tickets where id = p_ticket and user_id = v_user for update;
  if k.id is null then perform private.raise_error('not_found'); end if;
  if k.status in ('resolved', 'closed') and not coalesce(p_reopen, false) then perform private.raise_error('conflict', 'support_reopen_first'); end if;
  perform private.check_rate_limit('support_reply:' || v_user, 30, interval '1 hour');
  insert into public.support_messages (ticket_id, author_id, from_staff, body)
  values (k.id, v_user, false, private.support_text(p_body, 1, 5000, 'support_message')) returning id into v_message;
  perform private.support_attach(v_user, k.id, v_message, p_files);
  if k.status in ('resolved', 'closed') then
    update public.support_tickets set status = 'under_review', resolved_at = null, updated_at = now() where id = k.id;
    perform private.support_event(k.id, 'reopened', k.status, 'under_review');
  elsif k.status = 'awaiting_user' then
    update public.support_tickets set status = 'under_review', updated_at = now() where id = k.id;
    perform private.support_event(k.id, 'status', k.status, 'under_review');
  else
    update public.support_tickets set updated_at = now() where id = k.id;
  end if;
  insert into public.support_emails (ticket_id, message_id, kind) values (k.id, v_message, 'tech_update');
  perform private.notify_platform('support:manage', 'support.user_reply', 'support_ticket', k.id::text);
end;
$$;

create function public.support_discard_file(p_file uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  delete from public.support_files where id = p_file and user_id = auth.uid() and ticket_id is null;
end;
$$;

-- The reporter and support staff only, and only once the scan has recorded the file clean.
create function public.support_file_access(p_file uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.support_files;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  select * into f from public.support_files where id = p_file and scan_status = 'clean';
  if f.id is null or not (f.user_id = auth.uid() or (f.ticket_id is not null and private.has_platform_permission('support:manage'))) then
    perform private.raise_error('not_found');
  end if;
  return jsonb_build_object('storage_path', f.storage_path, 'mime_type', f.mime_type, 'file_name', f.file_name, 'kind', f.kind);
end;
$$;

-- ---------------------------------------------------------------- support staff
create function public.admin_support_list(p_filter jsonb default '{}'::jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := private.require_support_staff();
  v_kind text := nullif(p_filter ->> 'kind', '');
  v_area text := nullif(p_filter ->> 'area', '');
  v_status text := coalesce(nullif(p_filter ->> 'status', ''), 'open');
  v_priority text := nullif(p_filter ->> 'priority', '');
  v_who text := nullif(p_filter ->> 'assigned', '');
  v_q text := nullif(btrim(left(p_filter ->> 'q', 80)), '');
  v_like text := '%' || replace(replace(replace(coalesce(v_q, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_page integer := greatest(coalesce(nullif(regexp_replace(coalesce(p_filter ->> 'page', ''), '\D', '', 'g'), '')::integer, 1), 1);
begin
  return (
    with hit as (
      select k.*, pr.display_name, u.email::text as email, o.name as org_name
      from public.support_tickets k
      join auth.users u on u.id = k.user_id
      left join public.profiles pr on pr.id = k.user_id
      left join public.organisations o on o.id = k.org_id
      where (v_area is null or k.area = v_area)
        and (v_status = 'all' or (v_status = 'open' and k.status not in ('resolved', 'closed')) or k.status = v_status)
        and (v_priority is null or k.priority = v_priority)
        and (v_who is null or (v_who = 'none' and k.assigned_to is null) or (v_who = 'me' and k.assigned_to = v_user) or k.assigned_to::text = v_who)
        and (v_q is null or k.ref ilike v_like or k.subject ilike v_like or u.email ilike v_like or pr.display_name ilike v_like or o.name ilike v_like)
    ), shown as (
      select * from hit where v_kind is null or kind = v_kind or (v_kind = 'support' and kind in ('question', 'complaint'))
    )
    select jsonb_build_object(
      'total', (select count(*) from shown),
      'counts', jsonb_build_object('all', (select count(*) from hit), 'problem', (select count(*) from hit where kind = 'problem'),
        'suggestion', (select count(*) from hit where kind = 'suggestion'), 'support', (select count(*) from hit where kind in ('question', 'complaint'))),
      'tickets', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'ref', x.ref, 'kind', x.kind, 'area', x.area, 'subject', x.subject,
          'status', x.status, 'priority', x.priority, 'reporter', coalesce(nullif(x.display_name, ''), x.email), 'org_name', x.org_name,
          'assigned_name', (select coalesce(nullif(a.display_name, ''), '-') from public.profiles a where a.id = x.assigned_to),
          'email_failed', exists (select 1 from public.support_emails e where e.ticket_id = x.id and e.status = 'failed'),
          'created_at', x.created_at, 'updated_at', x.updated_at) order by x.rank, x.updated_at desc)
        from (select s.*, array_position(array['urgent', 'high', 'normal', 'low'], s.priority) as rank from shown s
              order by rank, s.updated_at desc limit 20 offset (v_page - 1) * 20) x), '[]'::jsonb)));
end;
$$;

create function public.admin_support_open_count() returns integer language sql stable security definer set search_path = '' as $$
  select case when private.has_platform_permission('support:manage')
    then (select count(*)::integer from public.support_tickets where status in ('submitted', 'under_review', 'in_progress')) else 0 end
$$;

create function public.admin_support_ticket(p_ticket uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  k public.support_tickets;
begin
  perform private.require_support_staff();
  select * into k from public.support_tickets where id = p_ticket;
  if k.id is null then perform private.raise_error('not_found'); end if;
  return jsonb_build_object('id', k.id, 'ref', k.ref, 'kind', k.kind, 'area', k.area, 'subject', k.subject, 'description', k.description,
    'steps', k.steps, 'diagnostics', k.diagnostics, 'status', k.status, 'priority', k.priority, 'assigned_to', k.assigned_to,
    'created_at', k.created_at, 'updated_at', k.updated_at, 'resolved_at', k.resolved_at,
    'reporter', (select jsonb_build_object('name', pr.display_name, 'email', u.email, 'language', pr.language)
                 from auth.users u left join public.profiles pr on pr.id = u.id where u.id = k.user_id),
    'org_name', (select o.name from public.organisations o where o.id = k.org_id),
    'files', private.support_files_json(k.id, null),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'from_staff', m.from_staff, 'internal', m.internal, 'body', m.body,
        'created_at', m.created_at, 'author', (select pr.display_name from public.profiles pr where pr.id = m.author_id),
        'files', private.support_files_json(k.id, m.id)) order by m.created_at)
      from public.support_messages m where m.ticket_id = k.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('action', e.action, 'from', e.from_value, 'to', e.to_value, 'created_at', e.created_at,
        'actor', (select pr.display_name from public.profiles pr where pr.id = e.actor_id)) order by e.created_at)
      from public.support_events e where e.ticket_id = k.id), '[]'::jsonb),
    'emails', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'status', e.status, 'attempts', e.attempts,
        'last_error', e.last_error, 'delivery', e.delivery, 'sent_at', e.sent_at, 'created_at', e.created_at) order by e.created_at)
      from public.support_emails e where e.ticket_id = k.id), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name)
      from (select distinct m.user_id as id, coalesce(nullif(pr.display_name, ''), '-') as name
            from public.memberships m
            join public.organisations o on o.id = m.org_id and o.type = 'mitra'
            join public.role_permissions rp on rp.role = m.role and rp.permission = 'support:manage'
            left join public.profiles pr on pr.id = m.user_id
            where m.status = 'active') s), '[]'::jsonb));
end;
$$;

create function private.support_set_status(p_ticket public.support_tickets, p_status text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_status is null or p_status = p_ticket.status then return false; end if;
  if p_status not in ('submitted', 'under_review', 'in_progress', 'awaiting_user', 'resolved', 'closed') then perform private.raise_error('invalid', 'invalid_data'); end if;
  update public.support_tickets set status = p_status, updated_at = now(),
    resolved_at = case when p_status in ('resolved', 'closed') then coalesce(resolved_at, now()) end where id = p_ticket.id;
  perform private.support_event(p_ticket.id, 'status', p_ticket.status, p_status);
  return true;
end;
$$;

create function private.support_notify_reporter(p_ticket public.support_tickets, p_kind text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, entity_type, entity_id) values (p_ticket.user_id, p_kind, 'support_ticket', p_ticket.id::text)
$$;

create function public.admin_support_update(p_ticket uuid, p_changes jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare
  k public.support_tickets;
  v_to uuid;
begin
  perform private.require_support_staff();
  select * into k from public.support_tickets where id = p_ticket for update;
  if k.id is null then perform private.raise_error('not_found'); end if;
  if private.support_set_status(k, p_changes ->> 'status') then perform private.support_notify_reporter(k, 'support.status'); end if;
  if p_changes ? 'priority' and p_changes ->> 'priority' is distinct from k.priority then
    if coalesce(p_changes ->> 'priority', '') not in ('low', 'normal', 'high', 'urgent') then perform private.raise_error('invalid', 'invalid_data'); end if;
    update public.support_tickets set priority = p_changes ->> 'priority' where id = k.id;
    perform private.support_event(k.id, 'priority', k.priority, p_changes ->> 'priority');
  end if;
  if p_changes ? 'assigned_to' then
    begin
      v_to := nullif(p_changes ->> 'assigned_to', '')::uuid;
    exception when invalid_text_representation then
      perform private.raise_error('invalid', 'invalid_data');
    end;
    if v_to is distinct from k.assigned_to then
      if v_to is not null and not exists (
        select 1 from public.memberships m join public.organisations o on o.id = m.org_id and o.type = 'mitra'
        join public.role_permissions rp on rp.role = m.role and rp.permission = 'support:manage'
        where m.user_id = v_to and m.status = 'active') then
        perform private.raise_error('invalid', 'invalid_data');
      end if;
      update public.support_tickets set assigned_to = v_to where id = k.id;
      perform private.support_event(k.id, 'assigned', null, (select pr.display_name from public.profiles pr where pr.id = v_to));
    end if;
  end if;
end;
$$;

create function public.admin_support_message(p_ticket uuid, p_body text, p_internal boolean, p_status text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_support_staff();
  k public.support_tickets;
begin
  select * into k from public.support_tickets where id = p_ticket for update;
  if k.id is null then perform private.raise_error('not_found'); end if;
  insert into public.support_messages (ticket_id, author_id, from_staff, internal, body)
  values (k.id, v_user, true, coalesce(p_internal, true), private.support_text(p_body, 1, 5000, 'support_message'));
  if coalesce(p_internal, true) then
    perform private.write_audit('support.note', null, 'support_ticket', k.id::text, '{}'::jsonb);
    return;
  end if;
  update public.support_tickets set updated_at = now() where id = k.id;
  perform private.support_set_status(k, nullif(p_status, ''));
  perform private.write_audit('support.reply', null, 'support_ticket', k.id::text, '{}'::jsonb);
  perform private.support_notify_reporter(k, 'support.reply');
end;
$$;

-- Puts a failed email back in the queue. An email that was sent is never sent again.
create function public.admin_support_retry_email(p_email uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_ticket uuid;
begin
  perform private.require_support_staff();
  update public.support_emails set status = 'pending', attempts = 0, next_attempt_at = now(), last_error = null
  where id = p_email and status = 'failed' returning ticket_id into v_ticket;
  if v_ticket is null then perform private.raise_error('not_found'); end if;
  perform private.write_audit('support.email_retry', null, 'support_ticket', v_ticket::text, '{}'::jsonb);
end;
$$;

-- ---------------------------------------------------------------- server only: files
create function public.service_register_support_file(p_user uuid, p_kind text, p_mime text, p_size bigint, p_sha256 text, p_storage_path text, p_file_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_storage_path is null or p_storage_path !~ ('^support/' || p_user::text || '/[A-Za-z0-9._-]{8,120}$') then perform private.raise_error('invalid', 'invalid_path'); end if;
  if (select count(*) from public.support_files f where f.user_id = p_user and f.ticket_id is null) >= 20
     or (select coalesce(sum(f.size_bytes), 0) from public.support_files f where f.user_id = p_user) + p_size > 262144000 then
    perform private.raise_error('invalid', 'support_storage_full');
  end if;
  insert into public.support_files (user_id, kind, storage_path, mime_type, size_bytes, sha256, file_name)
  values (p_user, p_kind, p_storage_path, p_mime, p_size, p_sha256, left(p_file_name, 160)) returning id into v_id;
  return v_id;
end;
$$;

create function public.service_claim_support_scans(p_limit integer) returns table (id uuid, storage_path text, mime_type text, sha256 text)
language sql security definer set search_path = '' as $$
  update public.support_files f set scan_due_at = now() + interval '10 minutes', scan_attempts = f.scan_attempts + 1
  where f.id in (select x.id from public.support_files x
                 where x.scan_status in ('pending', 'failed') and x.scan_attempts < 12 and x.scan_due_at <= now()
                 order by x.scan_due_at limit least(greatest(p_limit, 1), 10) for update skip locked)
  returning f.id, f.storage_path, f.mime_type, f.sha256
$$;

create function public.service_finish_support_scan(p_id uuid, p_result text, p_engine text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_result in ('clean', 'infected') then
    update public.support_files set scan_status = p_result, scan_engine = left(p_engine, 120) where id = p_id;
    if p_result = 'infected' then
      insert into public.support_purges (storage_path) select storage_path from public.support_files where id = p_id on conflict do nothing;
    end if;
  else
    update public.support_files set scan_status = 'failed', scan_due_at = now() + interval '2 minutes' where id = p_id;
  end if;
end;
$$;

create function public.service_list_support_purges(p_limit integer) returns setof text language plpgsql security definer set search_path = '' as $$
begin
  delete from public.support_files where ticket_id is null and created_at < now() - interval '1 day';
  return query select p.storage_path from public.support_purges p order by p.queued_at limit least(greatest(p_limit, 1), 100);
end;
$$;

create function public.service_complete_support_purge(p_path text) returns void language sql security definer set search_path = '' as $$
  delete from public.support_purges where storage_path = p_path
$$;

-- ---------------------------------------------------------------- server only: emails
create function public.service_claim_support_emails(p_limit integer default 10) returns setof jsonb
language plpgsql security definer set search_path = '' as $$
begin
  -- The reporter's copy needs a confirmed, real address (synthetic accounts are never mailed). The team's copy always goes.
  update public.support_emails e set status = 'skipped', last_error = 'no_usable_address'
  where e.kind = 'user_confirm' and e.status = 'pending' and not exists (
    select 1 from public.support_tickets k join auth.users u on u.id = k.user_id
    where k.id = e.ticket_id and u.email_confirmed_at is not null and u.email !~* '(\.(test|example|invalid|localhost)|@example\.(com|org|net))$');
  update public.support_emails e set status = 'failed', last_error = coalesce(e.last_error, 'timeout')
  where e.status = 'sending' and e.locked_until < now() and e.attempts >= 8;
  return query
  with due as (
    select e.id from public.support_emails e
    where ((e.status = 'pending' and e.next_attempt_at <= now()) or (e.status = 'sending' and e.locked_until < now())) and e.attempts < 8
    order by e.created_at limit least(greatest(coalesce(p_limit, 10), 1), 50) for update skip locked
  ), upd as (
    update public.support_emails e set status = 'sending', attempts = e.attempts + 1, locked_until = now() + interval '5 minutes'
    from due where e.id = due.id returning e.*
  )
  select jsonb_build_object('id', x.id, 'kind', x.kind, 'attempts', x.attempts, 'ticket_id', k.id, 'ref', k.ref, 'ticket_kind', k.kind, 'area', k.area,
      'subject', k.subject, 'description', k.description, 'steps', k.steps, 'diagnostics', k.diagnostics, 'status', k.status, 'created_at', k.created_at,
      'reporter_name', pr.display_name, 'reporter_email', u.email, 'language', coalesce(pr.language, 'en'),
      'org_name', (select o.name from public.organisations o where o.id = k.org_id),
      'message', (select m.body from public.support_messages m where m.id = x.message_id),
      'files', (select count(*) from public.support_files f where f.ticket_id = k.id and f.message_id is not distinct from x.message_id))
  from upd x join public.support_tickets k on k.id = x.ticket_id
  join auth.users u on u.id = k.user_id left join public.profiles pr on pr.id = k.user_id;
end;
$$;

create function public.service_mark_support_email(p_id uuid, p_ok boolean, p_error text, p_provider text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_ok then
    update public.support_emails set status = 'sent', sent_at = now(), locked_until = null, last_error = null, provider_id = left(p_provider, 100)
    where id = p_id and status = 'sending';
  else
    -- Tries again after 2, 8, 18, 32, 50, 72 and 98 minutes, inside the provider's 24 hours of duplicate protection.
    update public.support_emails set status = case when attempts >= 8 then 'failed' else 'pending' end,
      next_attempt_at = now() + (attempts * attempts * 2) * interval '1 minute', locked_until = null, last_error = left(coalesce(p_error, 'send_failed'), 300)
    where id = p_id and status = 'sending';
  end if;
end;
$$;

create function public.service_support_email_event(p_provider text, p_event text) returns void
language sql security definer set search_path = '' as $$
  update public.support_emails set delivery = p_event
  where provider_id = p_provider and p_event in ('delivered', 'delayed', 'bounced', 'complained')
    -- Reports can arrive out of order: a late "delayed" never replaces a final answer.
    and (p_event <> 'delayed' or delivery is null)
$$;

-- Staff notices about tickets stay in the app: the support inbox already gets its own email.
create or replace function private.enqueue_notification_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind like 'gov.%' or new.kind in ('news_reminder', 'news_match') then return new; end if;
  if new.kind like 'post.%' or new.kind = 'business.followed' then return new; end if;
  if new.kind in ('support.new', 'support.user_reply') then return new; end if;
  if new.kind ~ '^(verification|supplier|product)\.(file_rejected|file_replace|scan_delayed|scan_stuck)$' then return new; end if;
  insert into private.notification_email_queue (notification_id, status, last_error)
  select new.id,
         case when exists (select 1 from public.email_preferences p where p.user_id = new.user_id and not p.transactional) then 'skipped' else 'pending' end,
         case when exists (select 1 from public.email_preferences p where p.user_id = new.user_id and not p.transactional) then 'opted_out' end
  on conflict (notification_id) do nothing;
  return new;
end;
$$;

-- ---------------------------------------------------------------- grants
revoke all on function private.queue_support_purge(), private.require_support_staff(), private.support_text(text, integer, integer, text),
  private.support_diagnostics(jsonb), private.support_attach(uuid, uuid, uuid, jsonb), private.support_files_json(uuid, uuid),
  private.support_event(uuid, text, text, text), private.support_set_status(public.support_tickets, text),
  private.support_notify_reporter(public.support_tickets, text) from public, anon, authenticated, service_role;
revoke all on function public.support_submit(jsonb), public.support_my_tickets(integer, integer), public.support_ticket(uuid),
  public.support_reply(uuid, text, jsonb, boolean), public.support_discard_file(uuid), public.support_file_access(uuid),
  public.admin_support_list(jsonb), public.admin_support_open_count(), public.admin_support_ticket(uuid), public.admin_support_update(uuid, jsonb),
  public.admin_support_message(uuid, text, boolean, text), public.admin_support_retry_email(uuid),
  public.service_register_support_file(uuid, text, text, bigint, text, text, text), public.service_claim_support_scans(integer),
  public.service_finish_support_scan(uuid, text, text), public.service_list_support_purges(integer), public.service_complete_support_purge(text),
  public.service_claim_support_emails(integer), public.service_mark_support_email(uuid, boolean, text, text), public.service_support_email_event(text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.support_submit(jsonb), public.support_my_tickets(integer, integer), public.support_ticket(uuid),
  public.support_reply(uuid, text, jsonb, boolean), public.support_discard_file(uuid), public.support_file_access(uuid),
  public.admin_support_list(jsonb), public.admin_support_open_count(), public.admin_support_ticket(uuid), public.admin_support_update(uuid, jsonb),
  public.admin_support_message(uuid, text, boolean, text), public.admin_support_retry_email(uuid) to authenticated;
grant execute on function public.service_register_support_file(uuid, text, text, bigint, text, text, text), public.service_claim_support_scans(integer),
  public.service_finish_support_scan(uuid, text, text), public.service_list_support_purges(integer), public.service_complete_support_purge(text),
  public.service_claim_support_emails(integer), public.service_mark_support_email(uuid, boolean, text, text), public.service_support_email_event(text, text)
  to service_role;
