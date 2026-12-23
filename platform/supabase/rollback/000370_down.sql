-- ROLLBACK for 20260701000370_message_attachments.sql. NOT a migration (never applied automatically). NON-DESTRUCTIVE.
-- Before running, stop the app from offering attachments (deploy the previous release), otherwise uploads fail with errors.
--
-- What it keeps (nothing a person sent is lost):
--   * Every message stays. A message that was only files (empty body) gets the neutral placeholder text
--     '[Attachment removed by system rollback: <file names>]' so the older release, which needs text, can show it.
--   * The metadata of every file (conversation, message, uploader, name, type, size, hash, picture size, scan result, storage path,
--     order, times) is copied into public.message_attachments_rolled_back, created here. It is not readable by the app's roles
--     (no grants, row level security on, no policy): only the database owner and the service key can read it. A later re-apply of
--     migration 370 can be reconciled from it. Running this script twice does not duplicate rows.
--   * The file objects in the private bucket are NOT touched (SQL cannot, and must not, delete them). They stay under `enq/<conversation>/`
--     and are listed by storage_path in the retained table. Remove them with the Storage API only when the owner decides.
-- What it removes: the attachment table, its functions and the cleanup queue table (it only lists objects waiting to be deleted).
begin;

-- 1. Keep the metadata (a copy of the columns that describe a file; never file bytes) -----------------------------------------------
create table if not exists public.message_attachments_rolled_back (
  id uuid primary key,
  enquiry_id uuid not null,
  message_id uuid,
  uploader_user_id uuid,
  uploader_org_id uuid,
  display_name text not null,
  mime_type text not null,
  size_bytes bigint not null,
  sha256 text not null,
  width integer,
  height integer,
  storage_path text not null,
  scan_status text not null,
  scan_reason text,
  position smallint not null default 0,
  created_at timestamptz not null,
  removed_at timestamptz,
  rolled_back_at timestamptz not null default now()
);
comment on table public.message_attachments_rolled_back is 'Metadata of message files kept by the rollback of migration 370. Not readable by app roles. File objects remain in the private bucket message-attachments at storage_path.';
alter table public.message_attachments_rolled_back enable row level security;
revoke all on public.message_attachments_rolled_back from anon, authenticated;

do $$
begin
  if to_regclass('public.message_attachments') is not null then
    insert into public.message_attachments_rolled_back
      (id, enquiry_id, message_id, uploader_user_id, uploader_org_id, display_name, mime_type, size_bytes, sha256, width, height,
       storage_path, scan_status, scan_reason, position, created_at, removed_at)
    select id, enquiry_id, message_id, uploader_user_id, uploader_org_id, display_name, mime_type, size_bytes, sha256, width, height,
           storage_path, scan_status::text, scan_reason, position, created_at, removed_at
      from public.message_attachments
    on conflict (id) do nothing;

    -- 2. Messages that were only files get a placeholder instead of being deleted -------------------------------------------------
    update public.enquiry_messages m
       set body = left('[Attachment removed by system rollback' ||
             coalesce(': ' || (select string_agg(regexp_replace(a.display_name, '[[:cntrl:]]', '', 'g'), ', ' order by a.position, a.created_at)
                                 from public.message_attachments a where a.message_id = m.id), '') || ']', 4000)
     where m.body = '';
  end if;
end $$;
-- Any other empty message (none should exist) still gets a placeholder, so the original constraint can be restored without data loss.
update public.enquiry_messages set body = '[Attachment removed by system rollback]' where body = '';

-- 3. Remove the feature --------------------------------------------------------------------------------------------------------------
drop function if exists public.service_complete_message_attachment_purge(text);
drop function if exists public.service_list_message_attachment_purges(integer);
drop function if exists public.service_expire_staged_message_attachments();
drop function if exists public.service_list_unscanned_message_attachments(integer);
drop function if exists public.service_finish_message_scan(uuid, uuid, text, text, text);
drop function if exists public.service_claim_message_scans(integer, integer);
drop function if exists public.post_enquiry_message_with_attachments(uuid, text, text, uuid[]);
drop function if exists public.get_message_attachment_access(uuid);
drop function if exists public.remove_staged_message_attachment(uuid);
drop function if exists public.service_record_rejected_message_upload(uuid, uuid, text, text);
drop function if exists public.service_register_message_attachment(uuid, uuid, text, text, bigint, text, text, integer, integer, public.scan_status, text);
drop function if exists public.authorize_message_attachment_upload(uuid);

drop table if exists public.message_attachments;
drop table if exists private.message_attachment_cleanup;
drop function if exists private.message_attachment_queue_cleanup();

alter table public.enquiry_messages
  drop constraint enquiry_messages_body_check,
  add constraint enquiry_messages_body_check check (char_length(body) between 1 and 4000 and translate(body, E'\t\r\n', '') !~ '[[:cntrl:]]');

commit;

-- The bucket row `message-attachments` is left in place with its objects (see above). To remove both later, after deleting the objects
-- through the Storage API:  delete from storage.buckets where id = 'message-attachments';
