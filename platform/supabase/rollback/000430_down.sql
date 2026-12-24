-- Rollback for 20260701000430_support_tickets.sql. Removes the functions and the staff permission, so nothing can be sent or read.
-- Tickets, messages, files, history and the email log are kept. private.enqueue_notification_email keeps its harmless extra line.
-- Deploy the earlier app first.
begin;
drop function if exists public.support_submit(jsonb), public.support_my_tickets(integer, integer), public.support_ticket(uuid),
  public.support_reply(uuid, text, jsonb, boolean), public.support_discard_file(uuid), public.support_file_access(uuid),
  public.admin_support_list(jsonb), public.admin_support_open_count(), public.admin_support_ticket(uuid), public.admin_support_update(uuid, jsonb),
  public.admin_support_message(uuid, text, boolean, text), public.admin_support_retry_email(uuid),
  public.service_register_support_file(uuid, text, text, bigint, text, text, text), public.service_claim_support_scans(integer),
  public.service_finish_support_scan(uuid, text, text), public.service_list_support_purges(integer), public.service_complete_support_purge(text),
  public.service_claim_support_emails(integer), public.service_mark_support_email(uuid, boolean, text, text), public.service_support_email_event(text, text);
delete from public.role_permissions where permission = 'support:manage';
commit;
