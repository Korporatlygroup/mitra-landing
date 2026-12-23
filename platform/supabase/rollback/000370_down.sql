-- ROLLBACK for 20260701000370_message_attachments.sql. NOT a migration (never applied automatically).
-- Removes the attachment table, its functions and cleanup queue. Messages and every other table are kept.
-- Before running, stop the app from offering attachments (deploy the previous release), otherwise uploads fail with errors.
--
-- Storage: the objects in the private bucket are not removed by SQL. Remove them first with the service key (the Storage API:
-- list and delete everything under the `enq/` prefix of bucket `message-attachments`), then drop the bucket the same way.
-- Supabase blocks deleting storage.objects / storage.buckets rows directly; the last statement below is therefore commented out.
begin;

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

-- Messages that were only files have an empty body: they cannot stay once the original constraint (migration 241) is back.
-- The files are already gone with the table, so these messages carry nothing.
delete from public.enquiry_messages where body = '';
alter table public.enquiry_messages
  drop constraint enquiry_messages_body_check,
  add constraint enquiry_messages_body_check check (char_length(body) between 1 and 4000 and translate(body, E'\t\r\n', '') !~ '[[:cntrl:]]');

commit;

-- After the objects have been deleted through the Storage API:
-- delete from storage.buckets where id = 'message-attachments';
