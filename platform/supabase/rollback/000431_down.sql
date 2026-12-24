-- Rollback for 20260701000431_email_summaries.sql. Deploy the earlier app first. Tables, columns, history and everyone's choices are kept.
-- On purpose the old one-email-per-notification sending does NOT come back: claim_notification_emails keeps returning nothing, so
-- notifications stay in the app and account and support email keep working. To bring the old sending back, run section 2 of migration 226 again.
begin;
drop function if exists public.claim_activity_summaries(integer), public.mark_activity_summary(uuid, boolean, text, text),
  public.service_email_room(), public.service_record_email(boolean, boolean, integer, boolean), public.set_email_preferences(boolean, boolean, text);
-- Without the app reporting usage nothing may stay paused.
update private.email_usage set paused_until = null where paused_until is not null;
update private.activity_summaries set status = 'cancelled', last_error = 'rolled_back' where status in ('pending', 'sending');
update private.notification_email_queue set status = 'skipped', last_error = 'rolled_back' where status in ('pending', 'sending');
commit;
