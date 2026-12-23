-- Message attachments: photos and documents in a conversation (PR 81 follow-up). ADDITIVE. Rollback: supabase/rollback/000370_down.sql.
-- The rollback is non-destructive: a message that was only files stays, with the text '[Attachment removed by system rollback: <names>]';
-- the files' metadata is copied into public.message_attachments_rolled_back (no app access); file objects in the bucket are never deleted
-- by it. Proven by tests/integration/message-attachments-rollback.test.ts (up, send a file-only message, down, check, up again, down again).
-- NOT applied to production by the author: listed for owner review.
--
-- What it adds
--   1. A private storage bucket `message-attachments` (no storage policy for any API role: only server code with the service key writes,
--      and every read goes through get_message_attachment_access + a short-lived signed URL).
--   2. public.message_attachments: one row per file, scoped to one conversation (enquiry). RLS lets only the conversation's members read it;
--      a file not yet sent with a message is visible only to the person who uploaded it. Columns the browser needs are the only ones granted.
--   3. The same scan states and lease columns as the other scanned file tables (migration 274), with their own small claim/finish functions,
--      so the shared scan queue functions are not changed.
--   4. post_enquiry_message_with_attachments: a message with up to 5 files and an optional caption. post_enquiry_message is unchanged.
--   5. One existing constraint is relaxed: enquiry_messages.body may be empty (a message that is only files). Every function that inserts a
--      message still requires text, except the new one, which requires text or at least one file.

-- 1. Bucket -------------------------------------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-attachments', 'message-attachments', false, 10485760, array[
  'image/jpeg', 'image/png', 'image/webp', 'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain', 'text/csv'])
on conflict (id) do nothing;

-- 2. Empty body allowed (message with files only) -------------------------------------------------------------------------------------
alter table public.enquiry_messages
  drop constraint enquiry_messages_body_check,
  add constraint enquiry_messages_body_check check (char_length(body) between 0 and 4000 and translate(body, E'\t\r\n', '') !~ '[[:cntrl:]]');

-- 3. The table ----------------------------------------------------------------------------------------------------------------------
create table public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries (id) on delete cascade,
  message_id uuid references public.enquiry_messages (id) on delete cascade,
  uploader_user_id uuid references auth.users (id) on delete set null,
  uploader_org_id uuid not null references public.organisations (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 120),
  mime_type text not null check (mime_type in (
    'image/jpeg', 'image/png', 'image/webp', 'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain', 'text/csv')),
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  width integer check (width between 1 and 12000),
  height integer check (height between 1 and 12000),
  storage_path text not null unique check (storage_path ~ '^enq/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|pdf|docx|xlsx|pptx|txt|csv)$'),
  scan_status public.scan_status not null default 'pending',
  scan_engine text check (char_length(scan_engine) <= 80),
  scanned_at timestamptz,
  scan_attempts integer not null default 0,
  scan_next_at timestamptz default now(),
  scan_lease uuid,
  scan_lease_until timestamptz,
  scan_reason text check (scan_reason in ('encrypted', 'limits', 'integrity', 'unavailable')),
  scan_purge boolean not null default false,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  -- The order the sender chose (files upload side by side, so upload time is not that order).
  position smallint not null default 0,
  -- A file lives in its own conversation's folder: the path and the row can never disagree about which conversation owns it.
  check (starts_with(storage_path, 'enq/' || enquiry_id::text || '/'))
);
create index message_attachments_message on public.message_attachments (message_id) where message_id is not null;
create index message_attachments_thread on public.message_attachments (enquiry_id, created_at) where removed_at is null;
create index message_attachments_staged on public.message_attachments (uploader_user_id, enquiry_id) where message_id is null and removed_at is null;
create index message_attachments_scan_due on public.message_attachments (scan_next_at) where scan_status in ('pending', 'failed') and removed_at is null;

alter table public.message_attachments enable row level security;
revoke all on public.message_attachments from anon, authenticated;
-- Never the storage path, the hash or the lease: the browser asks for a file by id and the server decides.
grant select (id, enquiry_id, message_id, uploader_org_id, display_name, mime_type, size_bytes, width, height, scan_status, scan_reason, created_at, position)
  on public.message_attachments to authenticated;
create policy message_attachments_read on public.message_attachments for select to authenticated
  using (removed_at is null and private.is_enquiry_member(enquiry_id)
         and (message_id is not null or uploader_user_id = (select auth.uid())));

-- Objects of rows that are deleted (a conversation or an organisation was erased) are removed from storage later, by the sweep.
create table private.message_attachment_cleanup (
  storage_path text primary key,
  queued_at timestamptz not null default now()
);
alter table private.message_attachment_cleanup enable row level security;
revoke all on private.message_attachment_cleanup from anon, authenticated, service_role;
create function private.message_attachment_queue_cleanup() returns trigger language plpgsql set search_path = '' as $$
begin
  insert into private.message_attachment_cleanup (storage_path) values (old.storage_path) on conflict (storage_path) do nothing;
  return old;
end $$;
create trigger message_attachments_cleanup after delete on public.message_attachments
  for each row execute function private.message_attachment_queue_cleanup();
revoke all on function private.message_attachment_queue_cleanup() from public, anon, authenticated, service_role;

-- 4. Before the upload: may this person attach a file to this conversation? -------------------------------------------------------------
create function public.authorize_message_attachment_upload(p_enquiry uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare e public.enquiries; v_org uuid;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  select * into e from public.enquiries where id = p_enquiry;
  if e.id is null or not private.is_enquiry_member(p_enquiry) then perform private.raise_error('not_found'); end if;
  if e.status in ('closed', 'blocked') then perform private.raise_error('conflict', 'enquiry_closed'); end if;
  if e.buyer_request_id is not null and exists (select 1 from public.buyer_requests r where r.id = e.buyer_request_id and r.status <> 'open') then
    perform private.raise_error('conflict', 'request_not_open');
  end if;
  v_org := case when private.has_permission(e.buyer_org_id, 'enquiry:write') then e.buyer_org_id
                when private.has_permission(e.seller_org_id, 'enquiry:write') then e.seller_org_id end;
  if v_org is null then perform private.raise_error('forbidden'); end if;
  -- Files waiting to be sent: at most 10 per person per conversation (they expire after a day).
  if (select count(*) from public.message_attachments a where a.enquiry_id = p_enquiry and a.uploader_user_id = auth.uid()
        and a.message_id is null and a.removed_at is null) >= 10 then
    perform private.raise_error('conflict', 'attachment_limit_reached');
  end if;
  -- And at most 300 files in one conversation.
  if (select count(*) from public.message_attachments a where a.enquiry_id = p_enquiry and a.removed_at is null) >= 300 then
    perform private.raise_error('conflict', 'attachment_conversation_limit');
  end if;
  return v_org;
end $$;

-- 5. Register a stored file (server code only; the user id comes from the verified session, the database re-checks membership) ------------
create function public.service_register_message_attachment(
  p_enquiry uuid, p_user uuid, p_name text, p_mime text, p_size bigint, p_sha256 text, p_path text,
  p_width integer, p_height integer, p_scan_status public.scan_status, p_scan_engine text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare e public.enquiries; v_org uuid; v_id uuid;
begin
  select * into e from public.enquiries x where x.id = p_enquiry for share;
  if e.id is null then perform private.raise_error('not_found'); end if;
  if e.status in ('closed', 'blocked') then perform private.raise_error('conflict', 'enquiry_closed'); end if;
  select m.org_id into v_org
  from public.memberships m
  join public.organisations o on o.id = m.org_id and o.status = 'active'
  join public.role_permissions rp on rp.role = m.role and rp.permission = 'enquiry:write'
  join auth.users u on u.id = m.user_id and u.deleted_at is null and (u.banned_until is null or u.banned_until < now())
  where m.user_id = p_user and m.status = 'active' and m.org_id in (e.buyer_org_id, e.seller_org_id)
  order by (m.org_id = e.buyer_org_id) desc limit 1;
  if v_org is null then perform private.raise_error('forbidden'); end if;
  if p_scan_status = 'infected' then perform private.raise_error('invalid', 'infected_not_stored'); end if;
  if p_path is null or not starts_with(p_path, 'enq/' || p_enquiry::text || '/') then perform private.raise_error('invalid', 'invalid_path'); end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 120 then perform private.raise_error('invalid', 'invalid_file_name'); end if;
  if (select count(*) from public.message_attachments a where a.enquiry_id = p_enquiry and a.uploader_user_id = p_user
        and a.message_id is null and a.removed_at is null) >= 10 then
    perform private.raise_error('conflict', 'attachment_limit_reached');
  end if;
  if (select count(*) from public.message_attachments a where a.enquiry_id = p_enquiry and a.removed_at is null) >= 300 then
    perform private.raise_error('conflict', 'attachment_conversation_limit');
  end if;
  insert into public.message_attachments (enquiry_id, uploader_user_id, uploader_org_id, display_name, mime_type, size_bytes, sha256, width, height,
    storage_path, scan_status, scan_engine, scanned_at, scan_next_at)
  values (p_enquiry, p_user, v_org, btrim(p_name), p_mime, p_size, p_sha256, p_width, p_height, p_path, p_scan_status, left(p_scan_engine, 80),
    case when p_scan_status = 'clean' then now() end, case when p_scan_status = 'clean' then null else now() end)
  returning id into v_id;
  perform private.write_audit_as(p_user, 'enquiry.attachment_uploaded', v_org, 'enquiry', p_enquiry::text,
    jsonb_build_object('attachment_id', v_id, 'mime', p_mime, 'size', p_size, 'scan', p_scan_status));
  return v_id;
end $$;

-- A refused upload (infected, unreadable, wrong type) leaves a trace, without the file.
create function public.service_record_rejected_message_upload(p_enquiry uuid, p_user uuid, p_reason text, p_sha256 text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare e public.enquiries; v_org uuid;
begin
  select * into e from public.enquiries x where x.id = p_enquiry;
  if e.id is null then return; end if;
  select m.org_id into v_org from public.memberships m
   where m.user_id = p_user and m.status = 'active' and m.org_id in (e.buyer_org_id, e.seller_org_id) limit 1;
  if v_org is null then return; end if;
  perform private.write_audit_as(p_user, 'enquiry.attachment_rejected', v_org, 'enquiry', p_enquiry::text,
    jsonb_build_object('reason', left(p_reason, 40), 'sha256', case when p_sha256 ~ '^[0-9a-f]{64}$' then p_sha256 end));
end $$;

-- 6. The uploader takes back a file that has not been sent ----------------------------------------------------------------------------
create function public.remove_staged_message_attachment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare a public.message_attachments;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  update public.message_attachments x set removed_at = now(), scan_purge = true, scan_next_at = null
   where x.id = p_id and x.uploader_user_id = auth.uid() and x.message_id is null and x.removed_at is null
   returning * into a;
  if a.id is null then perform private.raise_error('not_found'); end if;
  perform private.write_audit('enquiry.attachment_removed', a.uploader_org_id, 'enquiry', a.enquiry_id::text, jsonb_build_object('attachment_id', a.id));
end $$;

-- 7. Access: only a member of the conversation, only a sent and clean file. Returns what the server needs to sign a short-lived link. ----
create function public.get_message_attachment_access(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare a public.message_attachments;
begin
  if auth.uid() is null then return null; end if;
  select * into a from public.message_attachments x where x.id = p_id;
  if a.id is null or a.removed_at is not null or a.message_id is null or a.scan_status <> 'clean' or a.scan_purge
     or not private.is_enquiry_member(a.enquiry_id) then
    return null;
  end if;
  return jsonb_build_object('storage_path', a.storage_path, 'mime_type', a.mime_type, 'display_name', a.display_name, 'enquiry_id', a.enquiry_id);
end $$;

-- 8. Send a message with files. Same rules as post_enquiry_message (migration 241), plus the files. -------------------------------------
create function public.post_enquiry_message_with_attachments(p_enquiry uuid, p_body text, p_key text, p_attachments uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.enquiries; v_org uuid; v_id uuid;
  v_ids uuid[] := coalesce(p_attachments, array[]::uuid[]);
  v_body text := btrim(coalesce(p_body, ''), E' \t\r\n');
  v_linked integer;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  select * into e from public.enquiries where id = p_enquiry for update;
  if e.id is null or not private.is_enquiry_member(p_enquiry) then perform private.raise_error('not_found'); end if;
  if e.status in ('closed', 'blocked') then perform private.raise_error('conflict', 'enquiry_closed'); end if;
  if e.buyer_request_id is not null and exists (select 1 from public.buyer_requests r where r.id = e.buyer_request_id and r.status <> 'open') then
    perform private.raise_error('conflict', 'request_not_open');
  end if;
  v_org := case when private.has_permission(e.buyer_org_id, 'enquiry:write') then e.buyer_org_id
                when private.has_permission(e.seller_org_id, 'enquiry:write') then e.seller_org_id end;
  if v_org is null then perform private.raise_error('forbidden'); end if;
  if cardinality(v_ids) > 5 or cardinality(v_ids) <> cardinality(array(select distinct x from unnest(v_ids) x)) then
    perform private.raise_error('invalid', 'attachment_limit');
  end if;
  if char_length(v_body) > 4000 or translate(coalesce(p_body, ''), E'\t\r\n', '') ~ '[[:cntrl:]]'
     or (char_length(v_body) = 0 and cardinality(v_ids) = 0)
     or p_key is null or char_length(p_key) not between 8 and 100 then
    perform private.raise_error('invalid', 'invalid_message');
  end if;
  -- A retry of the same send (same key) returns the same message and attaches nothing twice.
  select id into v_id from public.enquiry_messages where enquiry_id = p_enquiry and sender_user_id = auth.uid() and client_key = p_key;
  if v_id is not null then return v_id; end if;
  perform private.check_rate_limit('message:' || auth.uid(), 60, interval '1 hour');
  insert into public.enquiry_messages (enquiry_id, sender_user_id, sender_org_id, body, client_key)
  values (p_enquiry, auth.uid(), v_org, v_body, p_key)
  on conflict (enquiry_id, sender_user_id, client_key) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.enquiry_messages where enquiry_id = p_enquiry and sender_user_id = auth.uid() and client_key = p_key;
    return v_id;
  end if;
  if cardinality(v_ids) > 0 then
    -- Only the sender's own, unsent files of this conversation, and never one that was blocked or has to be replaced.
    update public.message_attachments a set message_id = v_id, position = (u.n - 1)::smallint
      from unnest(v_ids) with ordinality as u(id, n)
     where a.id = u.id and a.enquiry_id = p_enquiry and a.uploader_user_id = auth.uid() and a.message_id is null and a.removed_at is null
       and a.scan_status <> 'infected' and not (a.scan_status = 'failed' and coalesce(a.scan_reason, 'unavailable') <> 'unavailable');
    get diagnostics v_linked = row_count;
    if v_linked <> cardinality(v_ids) then perform private.raise_error('conflict', 'attachment_unavailable'); end if;
  end if;
  update public.enquiries set status = case when v_org = e.buyer_org_id then 'awaiting_seller'::public.enquiry_status else 'awaiting_buyer'::public.enquiry_status end,
    updated_at = now(), version = version + 1 where id = e.id and status <> 'closed';
  perform private.notify_org(case when v_org = e.buyer_org_id then e.seller_org_id else e.buyer_org_id end,
    'enquiry:write', 'enquiry.message', 'enquiry', e.id::text);
  perform private.write_audit('enquiry.message', v_org, 'enquiry', e.id::text,
    jsonb_build_object('message_id', v_id, 'attachments', cardinality(v_ids)));
  return v_id;
end $$;

-- 9. The scan queue for message files (same lease, retry and give-up rules as migration 274) -------------------------------------------
create function public.service_claim_message_scans(p_limit integer, p_lease_seconds integer default 300)
returns table (id uuid, storage_path text, mime_type text, sha256 text, lease uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare r record; v_lease uuid; v_left integer := least(greatest(p_limit, 0), 25);
begin
  for r in
    select a.id, a.storage_path, a.mime_type, a.sha256, a.scan_attempts, a.uploader_org_id, a.enquiry_id from public.message_attachments a
    where a.scan_status in ('pending', 'failed') and a.removed_at is null and a.scan_next_at <= now()
      and (a.scan_lease_until is null or a.scan_lease_until < now())
    order by a.scan_next_at, a.created_at
    limit v_left for update skip locked
  loop
    if r.scan_attempts >= 6 then
      update public.message_attachments set scan_status = 'failed', scan_reason = 'unavailable', scan_next_at = null,
        scan_lease = null, scan_lease_until = null, scanned_at = now() where id = r.id;
      perform private.write_audit_as(null, 'enquiry.attachment_scan_gave_up', r.uploader_org_id, 'enquiry', r.enquiry_id::text,
        jsonb_build_object('attachment_id', r.id), 'system');
      continue;
    end if;
    v_lease := gen_random_uuid();
    update public.message_attachments set scan_attempts = scan_attempts + 1, scan_lease = v_lease,
      scan_lease_until = now() + make_interval(secs => least(greatest(p_lease_seconds, 30), 3600)) where id = r.id;
    id := r.id; storage_path := r.storage_path; mime_type := r.mime_type; sha256 := r.sha256; lease := v_lease;
    return next;
  end loop;
end $$;

create function public.service_finish_message_scan(p_id uuid, p_lease uuid, p_result text, p_engine text, p_sha256 text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare a public.message_attachments; v_result text := p_result; v_status public.scan_status;
begin
  if v_result not in ('clean', 'infected', 'encrypted', 'limits', 'integrity', 'unavailable') then perform private.raise_error('invalid', 'invalid_status'); end if;
  select * into a from public.message_attachments x where x.id = p_id and x.scan_lease = p_lease and x.scan_status in ('pending', 'failed') for update;
  if a.id is null then return 'stale'; end if;
  -- 'clean' counts only for the exact bytes that were registered.
  if v_result = 'clean' and a.sha256 is distinct from p_sha256 then v_result := 'integrity'; end if;
  if v_result = 'unavailable' and a.scan_attempts >= 6 then
    update public.message_attachments set scan_status = 'failed', scan_reason = 'unavailable', scan_next_at = null,
      scan_lease = null, scan_lease_until = null, scanned_at = now() where id = a.id;
    perform private.write_audit_as(null, 'enquiry.attachment_scan_gave_up', a.uploader_org_id, 'enquiry', a.enquiry_id::text,
      jsonb_build_object('attachment_id', a.id), 'system');
    return 'gave_up';
  end if;
  v_status := case v_result when 'clean' then 'clean' when 'infected' then 'infected' else 'failed' end;
  update public.message_attachments set
    scan_status = v_status,
    scan_engine = case when v_result in ('clean', 'infected') then left(p_engine, 80) else scan_engine end,
    scanned_at = now(),
    scan_lease = null, scan_lease_until = null,
    scan_reason = case when v_result in ('clean', 'infected') then null else v_result end,
    scan_next_at = case when v_result = 'unavailable' then now() + (array[2, 10, 30, 120, 720])[least(greatest(a.scan_attempts, 1), 5)] * interval '1 minute' end,
    scan_purge = (v_result = 'infected')
  where id = a.id;
  if v_result not in ('clean', 'unavailable') then
    perform private.write_audit_as(null, case when v_result = 'infected' then 'enquiry.attachment_blocked' else 'enquiry.attachment_needs_replacing' end,
      a.uploader_org_id, 'enquiry', a.enquiry_id::text, jsonb_build_object('attachment_id', a.id, 'reason', v_result), 'system');
  end if;
  return v_result;
end $$;

create function public.service_list_unscanned_message_attachments(p_limit integer)
returns table (id uuid, storage_path text, mime_type text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.storage_path, a.mime_type from public.message_attachments a
  where a.scan_status in ('pending', 'failed') and a.removed_at is null and a.scan_next_at is not null
  order by a.created_at
  limit least(greatest(p_limit, 1), 100)
$$;

-- Files never sent within a day are discarded (the person closed the page); then the objects of removed, blocked and erased files are listed.
create function public.service_expire_staged_message_attachments()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_count integer;
begin
  update public.message_attachments set removed_at = now(), scan_purge = true, scan_next_at = null
   where message_id is null and removed_at is null and created_at < now() - interval '24 hours';
  get diagnostics v_count = row_count;
  return v_count;
end $$;

create function public.service_list_message_attachment_purges(p_limit integer)
returns table (storage_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.storage_path from (
    select a.storage_path from public.message_attachments a where a.scan_purge
    union
    select c.storage_path from private.message_attachment_cleanup c
  ) p
  limit least(greatest(p_limit, 1), 100)
$$;

create function public.service_complete_message_attachment_purge(p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.message_attachments set scan_purge = false where storage_path = p_path and scan_purge;
  delete from private.message_attachment_cleanup where storage_path = p_path;
end $$;

-- 10. Who may call what ----------------------------------------------------------------------------------------------------------------
revoke all on function
  public.authorize_message_attachment_upload(uuid), public.remove_staged_message_attachment(uuid), public.get_message_attachment_access(uuid),
  public.post_enquiry_message_with_attachments(uuid, text, text, uuid[]),
  public.service_register_message_attachment(uuid, uuid, text, text, bigint, text, text, integer, integer, public.scan_status, text),
  public.service_record_rejected_message_upload(uuid, uuid, text, text),
  public.service_claim_message_scans(integer, integer), public.service_finish_message_scan(uuid, uuid, text, text, text),
  public.service_list_unscanned_message_attachments(integer), public.service_expire_staged_message_attachments(),
  public.service_list_message_attachment_purges(integer), public.service_complete_message_attachment_purge(text)
  from public, anon, authenticated, service_role;
grant execute on function
  public.authorize_message_attachment_upload(uuid), public.remove_staged_message_attachment(uuid), public.get_message_attachment_access(uuid),
  public.post_enquiry_message_with_attachments(uuid, text, text, uuid[])
  to authenticated;
grant execute on function
  public.service_register_message_attachment(uuid, uuid, text, text, bigint, text, text, integer, integer, public.scan_status, text),
  public.service_record_rejected_message_upload(uuid, uuid, text, text),
  public.service_claim_message_scans(integer, integer), public.service_finish_message_scan(uuid, uuid, text, text, text),
  public.service_list_unscanned_message_attachments(integer), public.service_expire_staged_message_attachments(),
  public.service_list_message_attachment_purges(integer), public.service_complete_message_attachment_purge(text)
  to service_role;
