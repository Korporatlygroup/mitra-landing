-- Email summaries and the daily budget (migration 431). One transaction, rolled back. Made-up people only; nothing is ever sent from here.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

create schema tt;
create function tt.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000431' || lpad(n::text, 2, '0'))::uuid $$;
create function tt.person(n integer, p_email text) returns void language sql as $$
  insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (tt.u(n), 'authenticated', 'authenticated', p_email, now(), '{}', '{}', now(), now())
$$;
-- A notification that arrived some minutes ago.
create function tt.tell(n integer, p_kind text, p_minutes integer, p_type text default null, p_entity text default null, p_org uuid default null) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.notifications (user_id, org_id, kind, entity_type, entity_id, created_at)
  values (tt.u(n), p_org, p_kind, coalesce(p_type, 'enquiry'), coalesce(p_entity, gen_random_uuid()::text), now() - make_interval(mins => p_minutes)) returning id into v;
  update private.notification_email_queue set created_at = now() - make_interval(mins => p_minutes) where notification_id = v;
  return v;
end $$;
create function tt.state(p uuid) returns text language sql as $$ select status || coalesce(':' || last_error, '') from private.notification_email_queue where notification_id = p $$;
create temp table got (run text, summary_id uuid, email text, language text, items jsonb, unsubscribe_token uuid, attempts integer);
create function tt.run(p_run text) returns integer language plpgsql as $$
declare c integer;
begin
  insert into got select p_run, * from public.claim_activity_summaries(50);
  get diagnostics c = row_count; return c;
end $$;

update private.notification_email_queue set status = 'skipped' where status in ('pending', 'sending'); -- a shared database starts clean
delete from private.activity_summaries; delete from private.email_usage;
update private.email_settings set daily_limit = 100, essential_reserve = 50, optional_daily_max = 40, summary_delay = '60 minutes', summary_gap = '24 hours';
select tt.person(1, 'one@inok-check.my'), tt.person(2, 'two@inok-check.my'), tt.person(3, 'three@inok-check.my'), tt.person(4, 'four@example.test'),
       tt.person(5, 'five@inok-check.my'), tt.person(6, 'six@inok-check.my'), tt.person(7, 'seven@inok-check.my');

-- What never becomes email
select is(private.email_item_type(k), null, k || ' stays in the app')
from unnest(array['post.liked', 'post.commented', 'post.replied', 'business.followed', 'order.in_progress', 'order.completed', 'support.new', 'support.status', 'a.new_kind']) k;
select tt.tell(1, 'post.liked', 90) as m \gset
select is((select count(*)::int from private.notification_email_queue where notification_id = :'m'), 0, 'a like is not queued');
select is((select count(*)::int from public.notifications where user_id = tt.u(1)), 1, 'but it is in the app');
delete from public.notifications where user_id = tt.u(1);

-- 20 messages, one email
select count(tt.tell(1, 'enquiry.message', 10)) from generate_series(1, 20);
select is(tt.run('early'), 0, 'nothing is sent in the first hour');
update private.notification_email_queue q set created_at = now() - interval '61 minutes' from public.notifications n where n.id = q.notification_id and n.user_id = tt.u(1);
select tt.tell(1, 'quote.sent', 61);
select tt.tell(1, 'enquiry.message', 5) as late \gset
select is(tt.run('first'), 1, '20 messages and a quotation make one email');
select is((select items->0->>'count' from got where run = 'first'), '20', 'which counts all 20');
select is((select jsonb_array_length(items) from got where run = 'first'), 2, 'with messages and the quotation together');
select ok((select unsubscribe_token is not null from got where run = 'first'), 'and an unsubscribe token');
select is(tt.state(:'late'), 'pending', 'a message from five minutes ago keeps waiting');
select is(tt.run('overlap'), 0, 'a second run finds nothing while the first is sending');
select public.mark_activity_summary((select summary_id from got where run = 'first'), true, null, 'msg_1');
select is((select count(*)::int from private.notification_email_queue q join public.notifications n on n.id = q.notification_id where n.user_id = tt.u(1) and q.status = 'sent'), 21, 'all 21 are closed');
update private.notification_email_queue set created_at = now() - interval '3 hours' where notification_id = :'late';
select is(tt.run('again'), 0, 'no second summary inside 24 hours');
update private.activity_summaries set sent_at = now() - interval '25 hours' where user_id = tt.u(1);
select is(tt.run('next day'), 1, 'after 24 hours new activity makes a new summary');
select is((select items->0->>'count' from got where run = 'next day'), '1', 'with only the new message: the 20 old ones are not repeated');
select public.mark_activity_summary((select summary_id from got where run = 'next day'), true);
update private.activity_summaries set sent_at = now() - interval '50 hours' where user_id = tt.u(1);
select is(tt.run('nothing new'), 0, 'and without new activity there is no further reminder');

-- Read or dealt with
select tt.tell(2, 'enquiry.message', 90) as m \gset
update public.notifications set read_at = now() where id = :'m';
select is(tt.run('read'), 0, 'reading it cancels the email');
select is(tt.state(:'m'), 'skipped:read', 'and it is closed as read');
insert into public.organisations (id, type, name, created_by) values (tt.u(91), 'business', 'Check seller', tt.u(2)), (tt.u(92), 'business', 'Check buyer', tt.u(3));
insert into public.enquiries (id, buyer_org_id, seller_org_id, origin, topic, opened_by_org_id, created_by) values (tt.u(80), tt.u(92), tt.u(91), 'listing', 'Check topic', tt.u(92), tt.u(3));
insert into public.enquiry_messages (enquiry_id, sender_user_id, sender_org_id, body) values (tt.u(80), tt.u(5), tt.u(91), 'A colleague answered');
select tt.tell(2, 'enquiry.message', 90, 'enquiry', tt.u(80)::text, tt.u(91)) as m \gset
select is(tt.run('answered'), 0, 'a colleague answering cancels the email');
select is(tt.state(:'m'), 'skipped:addressed', 'and it is closed as dealt with');
insert into public.quotations (id, enquiry_id, seller_org_id, buyer_org_id, status, created_by) values (tt.u(81), tt.u(80), tt.u(91), tt.u(92), 'declined', tt.u(2));
select tt.tell(3, 'quote.sent', 90, 'quotation', tt.u(81)::text, tt.u(92)) as m \gset
select tt.run('quote');
select is(tt.state(:'m'), 'skipped:addressed', 'an answered quotation is not chased');

-- Addresses and choices
select tt.tell(4, 'enquiry.message', 90) as m \gset
select tt.run('reserved');
select is(tt.state(:'m'), 'skipped:reserved_domain', 'made-up addresses are never mailed');
insert into public.email_preferences (user_id, transactional, messages, frequency) values (tt.u(5), true, false, 'weekly');
select tt.tell(5, 'enquiry.message', 90) as m \gset
select tt.tell(5, 'quote.sent', 90);
select is(tt.run('choices'), 1, 'activity still goes out');
select is(tt.state(:'m'), 'skipped:opted_out', 'without the messages that were switched off');
select public.mark_activity_summary((select summary_id from got where run = 'choices'), true);
update private.activity_summaries set sent_at = now() - interval '3 days' where user_id = tt.u(5);
select tt.tell(5, 'quote.sent', 90);
select is(tt.run('weekly'), 0, 'weekly means weekly');
select ok(public.email_unsubscribe((select unsubscribe_token from public.email_preferences where user_id = tt.u(5))), 'the link in the email works');
select ok((select not transactional and not messages from public.email_preferences where user_id = tt.u(5)), 'and stops both kinds');

-- Failures and the daily limit
select tt.tell(6, 'quote.sent', 90) as m \gset
select tt.run('quota');
select public.service_record_email(true, false, 100, true);
select public.mark_activity_summary((select summary_id from got where run = 'quota'), false, 'quota_exceeded');
select is((select status || attempts from private.activity_summaries where user_id = tt.u(6)), 'pending0', 'a full quota keeps the summary and uses no try');
select ok((select next_attempt_at > now() from private.activity_summaries where user_id = tt.u(6)), 'and waits for the next day');
select is(public.service_email_room(), 0, 'optional email is paused');
insert into public.support_tickets (id, user_id, kind, area, subject, description, client_key) values (tt.u(70), tt.u(6), 'problem', 'other', 'Check subject', 'Check description text', gen_random_uuid());
insert into public.support_emails (ticket_id, kind) values (tt.u(70), 'tech_new');
select is((select count(*)::int from public.service_claim_support_emails(50)), 0, 'support email is not tried again while the limit is reached');
select is((select status || attempts from public.support_emails where ticket_id = tt.u(70) and kind = 'tech_new'), 'pending0', 'but it is still queued');
update private.email_usage set paused_until = now() - interval '1 minute', provider_used = 60;
select is(public.service_email_room(), 0, 'near the limit optional email stays off: other apps used 60 of 100');
select is((select count(*)::int from public.service_claim_support_emails(50) c where (c->>'ticket_id')::uuid = tt.u(70)), 1, 'while support email goes out');
update private.activity_summaries set next_attempt_at = now() where user_id = tt.u(6);
update private.email_usage set provider_used = 10;
select is(tt.run('resumed'), 1, 'with room again the same summary is sent');
select is((select summary_id from got where run = 'resumed'), (select summary_id from got where run = 'quota'), 'it is the same one, so the provider can drop a repeat');
update private.email_usage set optional_sent = 40;
select tt.tell(7, 'quote.sent', 90) as m \gset
select is(tt.run('budget'), 0, 'the optional budget is a hard stop');
select is(tt.state(:'m'), 'pending', 'and the notification keeps waiting');

-- Rights
select is((select count(*)::int from public.claim_notification_emails(50)), 0, 'the old one-by-one queue is empty for an earlier app version');
select ok(not has_function_privilege('authenticated', 'public.claim_activity_summaries(integer)', 'execute') and not has_function_privilege('anon', 'public.service_record_email(boolean, boolean, integer, boolean)', 'execute')
  and not has_function_privilege('authenticated', 'public.mark_activity_summary(uuid, boolean, text, text)', 'execute') and has_function_privilege('authenticated', 'public.set_email_preferences(boolean, boolean, text)', 'execute'), 'only the server can run the queue; people can change their own choices');
select * from finish();
rollback;
