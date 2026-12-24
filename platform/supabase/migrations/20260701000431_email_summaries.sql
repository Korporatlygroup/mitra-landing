-- Fewer emails. In-app notifications do not change. Activity a person must act on waits (60 minutes by default); what is still unread and still
-- open is then sent as ONE summary, at most one per person in 24 hours. Likes, comments, follows and routine status changes are never emailed.
-- Optional email also stops well before the provider's daily limit, so account and support email always has room. Every number is a row in
-- private.email_settings. Reuses private.notification_email_queue (migration 226), public.email_preferences and the support email queue (430).

-- ---------------------------------------------------------------- settings and usage
create table private.email_settings (
  id boolean primary key default true check (id),
  daily_limit integer not null default 100 check (daily_limit > 0),          -- the provider's limit for one UTC day, shared by every app on the account
  essential_reserve integer not null default 50 check (essential_reserve >= 0), -- never used by optional email
  optional_daily_max integer not null default 40 check (optional_daily_max >= 0),
  summary_delay interval not null default interval '60 minutes' check (summary_delay >= interval '0'),
  summary_gap interval not null default interval '24 hours' check (summary_gap >= interval '1 hour')
);
insert into private.email_settings default values;
alter table private.email_settings enable row level security;

create table private.email_usage (
  day date primary key,                     -- UTC, like the provider's quota
  essential_sent integer not null default 0,
  optional_sent integer not null default 0,
  provider_used integer,                    -- what the provider reports for the whole account, other applications included
  paused_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table private.email_usage enable row level security;

create function private.email_paused_until() returns timestamptz language sql stable security definer set search_path = '' as $$
  select max(paused_until) from private.email_usage where paused_until > now()
$$;

-- How many optional emails may still go out today.
create function private.optional_email_room() returns integer language sql stable security definer set search_path = '' as $$
  select case when private.email_paused_until() is not null then 0 else greatest(0, least(
      s.daily_limit - s.essential_reserve - greatest(coalesce(u.essential_sent + u.optional_sent, 0), coalesce(u.provider_used, 0)),
      s.optional_daily_max - coalesce(u.optional_sent, 0))) end
  from private.email_settings s left join private.email_usage u on u.day = (now() at time zone 'utc')::date
$$;

create function public.service_email_room() returns integer language sql stable security definer set search_path = '' as $$
  select private.optional_email_room()
$$;

-- Called after every send. A quota refusal pauses the queues until the provider's day ends: nothing is lost and nothing is tried again before that.
create function public.service_record_email(p_optional boolean, p_ok boolean, p_used integer default null, p_quota boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare v_day date := (now() at time zone 'utc')::date;
begin
  insert into private.email_usage as u (day, essential_sent, optional_sent, provider_used, paused_until)
  values (v_day, (p_ok and not p_optional)::int, (p_ok and p_optional)::int, p_used,
          case when p_quota then ((v_day + 1)::timestamp at time zone 'utc') + interval '5 minutes' end)
  on conflict (day) do update set
    essential_sent = u.essential_sent + excluded.essential_sent, optional_sent = u.optional_sent + excluded.optional_sent,
    provider_used = greatest(u.provider_used, excluded.provider_used),
    paused_until = coalesce(excluded.paused_until, u.paused_until), updated_at = now();
end;
$$;

-- ---------------------------------------------------------------- preferences
alter table public.email_preferences
  add column messages boolean not null default true,
  add column frequency text not null default 'daily' check (frequency in ('daily', 'weekly')),
  add column unsubscribe_token uuid not null default gen_random_uuid();
create unique index email_preferences_token on public.email_preferences (unsubscribe_token);
update public.email_preferences set messages = transactional;
comment on column public.email_preferences.transactional is 'Business activity in the summary email';
comment on column public.email_preferences.messages is 'Unread messages and enquiries in the summary email';

create function public.set_email_preferences(p_activity boolean, p_messages boolean, p_frequency text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if p_activity is null or p_messages is null or p_frequency is null or p_frequency not in ('daily', 'weekly') then
    perform private.raise_error('invalid', 'invalid_preference');
  end if;
  perform private.check_rate_limit('emailpref:' || v_user, 30, interval '1 hour');
  insert into public.email_preferences (user_id, transactional, messages, frequency) values (v_user, p_activity, p_messages, p_frequency)
  on conflict (user_id) do update set transactional = excluded.transactional, messages = excluded.messages, frequency = excluded.frequency, updated_at = now();
end;
$$;

-- The earlier single switch still works and now covers both kinds.
create or replace function public.set_email_notifications(p_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if p_on is null then perform private.raise_error('invalid', 'invalid_preference'); end if;
  perform private.check_rate_limit('emailpref:' || v_user, 30, interval '1 hour');
  insert into public.email_preferences (user_id, transactional, messages) values (v_user, p_on, p_on)
  on conflict (user_id) do update set transactional = excluded.transactional, messages = excluded.messages, updated_at = now();
  return p_on;
end;
$$;

-- The token in a summary email stops summaries; the token in news and programme emails stops those, as before.
create or replace function public.email_unsubscribe(p_token uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  update public.email_preferences set transactional = false, messages = false, updated_at = now() where unsubscribe_token = p_token returning user_id into v_user;
  if v_user is not null then return true; end if;
  update public.news_prefs set weekly_email = false, email_consent_at = null, updated_at = now() where unsubscribe_token = p_token returning user_id into v_user;
  if v_user is null then return false; end if;
  update public.gov_notification_prefs set channel_email = false, email_unsubscribed_at = now(), updated_at = now() where user_id = v_user;
  return true;
end;
$$;

-- ---------------------------------------------------------------- what may be emailed at all
-- 'message', 'activity' or null (in-app only). A new kind stays in-app until it is added here on purpose.
-- Verification decisions are missing on purpose: the review screen already sends that email itself.
create function private.email_item_type(p_kind text) returns text language sql immutable set search_path = '' as $$
  select case
    when k in ('enquiry_opened', 'enquiry_message', 'request_question', 'sourcing_message', 'sourcing_reply') then 'message'
    when k in (
      'quote_sent', 'quote_revision_requested', 'quote_accepted', 'quote_declined', 'quote_withdrawn',
      'order_created', 'order_buyer_confirmation_pending', 'order_disputed', 'order_cancelled',
      'request_invited', 'request_interested', 'referral_proposed', 'join_requested',
      'sourcing_received', 'sourcing_rfq_received', 'sourcing_quote_received', 'sourcing_quote_reminder', 'sourcing_partner_response', 'sourcing_selected',
      'sourcing_counter', 'sourcing_counter_response', 'sourcing_sample_requested',
      'listing_approved', 'listing_rejected', 'listing_changes_requested', 'listing_suspended',
      'supplier_decided', 'supplier_suspended', 'product_decided', 'product_suspended', 'partner_decided', 'support_reply',
      'listing_submitted', 'verification_submitted', 'supplier_submitted', 'product_submitted', 'partner_submitted', 'duplicate_flagged') then 'activity'
  end
  from (select replace(p_kind, '.', '_') k) x
$$;

-- Dealt with already, by this person or a colleague.
create function private.notification_addressed(n public.notifications) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_kind text := replace(n.kind, '.', '_'); v_id uuid;
begin
  if n.entity_id is null or n.entity_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  v_id := n.entity_id::uuid;
  if n.entity_type = 'quotation' then
    return exists (select 1 from public.quotations q where q.id = v_id
      and ((v_kind = 'quote_sent' and q.status <> 'sent') or (v_kind = 'quote_revision_requested' and q.status <> 'revision_requested')));
  elsif n.entity_type = 'order' then
    return exists (select 1 from public.orders o where o.id = v_id
      and ((v_kind = 'order_created' and o.status <> 'agreed') or (v_kind = 'order_buyer_confirmation_pending' and o.status <> 'buyer_confirmation_pending')));
  elsif n.entity_type = 'enquiry' then
    return exists (select 1 from public.enquiry_messages m where m.enquiry_id = v_id and m.sender_org_id = n.org_id and m.created_at > n.created_at)
        or exists (select 1 from public.enquiries e where e.id = v_id and e.status in ('closed', 'blocked'));
  elsif n.entity_type = 'buyer_request' and v_kind = 'request_invited' then
    return exists (select 1 from public.buyer_requests r where r.id = v_id and r.status <> 'open');
  end if;
  return false;
end;
$$;

-- ---------------------------------------------------------------- summaries
create table private.activity_summaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  items jsonb not null,                     -- fixed when created, so a repeated send is word for word the same message
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'cancelled')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  last_error text check (char_length(last_error) <= 300),
  provider_id text check (char_length(provider_id) <= 100),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table private.activity_summaries enable row level security;
create unique index activity_summaries_one_open on private.activity_summaries (user_id) where status in ('pending', 'sending');
create index activity_summaries_user_sent on private.activity_summaries (user_id, sent_at desc) where status = 'sent';

alter table private.notification_email_queue add column summary_id uuid references private.activity_summaries (id) on delete set null;
create index notification_email_queue_summary on private.notification_email_queue (summary_id) where summary_id is not null;
create index notification_email_queue_waiting on private.notification_email_queue (created_at) where status = 'pending' and summary_id is null;

create or replace function private.enqueue_notification_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.email_item_type(new.kind) is null then return new; end if;
  insert into private.notification_email_queue (notification_id) values (new.id) on conflict (notification_id) do nothing;
  return new;
end;
$$;

-- Waiting rows under the old rules: routine kinds are dropped, the rest joins the first summary.
update private.notification_email_queue q set status = 'skipped', last_error = 'in_app_only', locked_until = null
  from public.notifications n where n.id = q.notification_id and q.status in ('pending', 'sending') and private.email_item_type(n.kind) is null;
update private.notification_email_queue set status = 'pending', attempts = 0, locked_until = null where status = 'sending';

-- One email per notification is over. An app version from before this change finds nothing to send.
create or replace function public.claim_notification_emails(p_limit integer default 25)
returns table (queue_id uuid, kind text, entity_type text, entity_id text, org_id uuid, email text, language text, attempts integer)
language sql security definer set search_path = '' as $$
  select null::uuid, null::text, null::text, null::text, null::uuid, null::text, null::text, null::integer where false
$$;

create function public.claim_activity_summaries(p_limit integer default 10)
returns table (summary_id uuid, email text, language text, items jsonb, unsubscribe_token uuid, attempts integer)
language plpgsql security definer set search_path = '' as $$
declare s private.email_settings; v_room integer; v_user uuid; v_id uuid; v_items jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('inok.activity_summaries')); -- one run at a time: overlapping jobs cannot build two summaries for one person
  select * into s from private.email_settings;

  -- Nothing to remind about any more, or no one who may be written to.
  update private.notification_email_queue q set status = 'skipped', last_error = x.why
  from (
    select n.id, case
        when n.read_at is not null then 'read'
        when u.email is null or u.email_confirmed_at is null then 'no_confirmed_address'
        when u.email ~* '(\.(test|example|invalid|localhost)|@example\.(com|org|net))$' then 'reserved_domain'
        when exists (select 1 from public.email_suppressions z where z.email = lower(u.email)) then 'suppressed'
        when not coalesce(case private.email_item_type(n.kind) when 'message' then p.messages else p.transactional end, true) then 'opted_out'
        when w.created_at < now() - greatest(s.summary_gap, case when p.frequency = 'weekly' then interval '7 days' else interval '0' end) - interval '2 days' then 'stale'
        when private.notification_addressed(n) then 'addressed'
      end why
    from private.notification_email_queue w
    join public.notifications n on n.id = w.notification_id
    join auth.users u on u.id = n.user_id
    left join public.email_preferences p on p.user_id = n.user_id
    where w.status = 'pending' and w.summary_id is null
  ) x where x.id = q.notification_id and x.why is not null;

  -- A summary that has not left yet is dropped when everything in it was read meanwhile, or the person switched it off.
  update private.activity_summaries a set status = 'cancelled', last_error = 'read'
  where a.status = 'pending' and (
    not exists (select 1 from private.notification_email_queue q join public.notifications n on n.id = q.notification_id where q.summary_id = a.id and n.read_at is null)
    or exists (select 1 from public.email_preferences p where p.user_id = a.user_id and not p.transactional and not p.messages));
  update private.activity_summaries a set status = 'failed', last_error = coalesce(a.last_error, 'timeout') where a.status = 'sending' and a.locked_until < now() and a.attempts >= 5;
  update private.notification_email_queue q set status = case a.status when 'failed' then 'failed' else 'skipped' end, last_error = a.last_error
  from private.activity_summaries a where a.id = q.summary_id and q.status = 'sending' and a.status in ('cancelled', 'failed');

  v_room := private.optional_email_room() - (select count(*) from private.activity_summaries a where a.status = 'sending' and a.locked_until >= now());
  v_room := least(v_room, least(greatest(coalesce(p_limit, 10), 1), 50));
  if v_room <= 0 then return; end if;

  for v_user in
    select n.user_id from private.notification_email_queue q
    join public.notifications n on n.id = q.notification_id
    left join public.email_preferences p on p.user_id = n.user_id
    where q.status = 'pending' and q.summary_id is null and q.created_at <= now() - s.summary_delay
      and not exists (select 1 from private.activity_summaries a where a.user_id = n.user_id and (a.status in ('pending', 'sending')
        or (a.status = 'sent' and a.sent_at > now() - greatest(s.summary_gap, case when p.frequency = 'weekly' then interval '7 days' else interval '0' end))))
    group by n.user_id order by min(q.created_at) limit v_room
  loop
    v_id := gen_random_uuid();
    select jsonb_agg(jsonb_build_object('kind', x.kind, 'count', x.c, 'entity_type', x.entity_type, 'entity_id', x.entity_id, 'org_id', x.org_id) order by x.kind) into v_items
    from (select n.kind, count(*) c, min(n.entity_type) entity_type, case when count(distinct n.entity_id) = 1 then min(n.entity_id) end entity_id,
                 case when count(distinct n.org_id) = 1 then min(n.org_id::text) end org_id
          from private.notification_email_queue q join public.notifications n on n.id = q.notification_id
          where n.user_id = v_user and q.status = 'pending' and q.summary_id is null and q.created_at <= now() - s.summary_delay group by n.kind) x;
    insert into private.activity_summaries (id, user_id, items) values (v_id, v_user, v_items);
    update private.notification_email_queue q set status = 'sending', summary_id = v_id
    from public.notifications n where n.id = q.notification_id and n.user_id = v_user and q.status = 'pending' and q.summary_id is null and q.created_at <= now() - s.summary_delay;
    insert into public.email_preferences (user_id) values (v_user) on conflict do nothing; -- gives the person an unsubscribe token
  end loop;

  return query
  with due as (
    select a.id from private.activity_summaries a
    where ((a.status = 'pending' and a.next_attempt_at <= now()) or (a.status = 'sending' and a.locked_until < now())) and a.attempts < 5
    order by a.created_at limit v_room for update skip locked
  ), upd as (
    update private.activity_summaries a set status = 'sending', attempts = a.attempts + 1, locked_until = now() + interval '5 minutes'
    from due where a.id = due.id returning a.*
  )
  select x.id, u.email::text, coalesce(pr.language, 'en')::text, x.items, p.unsubscribe_token, x.attempts
  from upd x join auth.users u on u.id = x.user_id join public.email_preferences p on p.user_id = x.user_id
  left join public.profiles pr on pr.id = x.user_id;
end;
$$;

create function public.mark_activity_summary(p_id uuid, p_ok boolean, p_error text default null, p_provider text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a private.activity_summaries;
begin
  update private.activity_summaries x set
    status = case when p_ok then 'sent' when p_error = 'quota_exceeded' then 'pending' when x.attempts >= 5 then 'failed' else 'pending' end,
    attempts = case when p_ok or p_error is distinct from 'quota_exceeded' then x.attempts else x.attempts - 1 end, -- a full quota is not a failed try
    next_attempt_at = case when p_ok then x.next_attempt_at when p_error = 'quota_exceeded' then coalesce(private.email_paused_until(), now() + interval '1 hour')
                           else now() + (x.attempts * x.attempts * 2) * interval '1 minute' end,
    sent_at = case when p_ok then now() end, locked_until = null, provider_id = left(p_provider, 100),
    last_error = case when p_ok then null else left(coalesce(p_error, 'send_failed'), 300) end
  where x.id = p_id and x.status = 'sending' returning * into a;
  if a.id is null then return; end if;
  if a.status in ('sent', 'failed') then
    update private.notification_email_queue q set status = a.status, sent_at = a.sent_at, last_error = a.last_error where q.summary_id = a.id and q.status = 'sending';
  end if;
end;
$$;

-- ---------------------------------------------------------------- support email: waits out a full quota, never dropped
create or replace function public.service_mark_support_email(p_id uuid, p_ok boolean, p_error text, p_provider text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_ok then
    update public.support_emails set status = 'sent', sent_at = now(), locked_until = null, last_error = null, provider_id = left(p_provider, 100)
    where id = p_id and status = 'sending';
  elsif p_error = 'quota_exceeded' then
    update public.support_emails set status = 'pending', attempts = greatest(attempts - 1, 0), locked_until = null, last_error = p_error,
      next_attempt_at = coalesce(private.email_paused_until(), now() + interval '1 hour')
    where id = p_id and status = 'sending';
  else
    -- Tries again after 2, 8, 18, 32, 50, 72 and 98 minutes, inside the provider's 24 hours of duplicate protection.
    update public.support_emails set status = case when attempts >= 8 then 'failed' else 'pending' end,
      next_attempt_at = now() + (attempts * attempts * 2) * interval '1 minute', locked_until = null, last_error = left(coalesce(p_error, 'send_failed'), 300)
    where id = p_id and status = 'sending';
  end if;
end;
$$;

create or replace function public.service_claim_support_emails(p_limit integer default 10) returns setof jsonb
language plpgsql security definer set search_path = '' as $$
begin
  -- The reporter's copy needs a confirmed, real address (synthetic accounts are never mailed). The team's copy always goes.
  update public.support_emails e set status = 'skipped', last_error = 'no_usable_address'
  where e.kind = 'user_confirm' and e.status = 'pending' and not exists (
    select 1 from public.support_tickets k join auth.users u on u.id = k.user_id
    where k.id = e.ticket_id and u.email_confirmed_at is not null and u.email !~* '(\.(test|example|invalid|localhost)|@example\.(com|org|net))$');
  update public.support_emails e set status = 'failed', last_error = coalesce(e.last_error, 'timeout')
  where e.status = 'sending' and e.locked_until < now() and e.attempts >= 8;
  if private.email_paused_until() is not null then return; end if; -- the provider's daily limit is reached: everything stays queued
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

-- ---------------------------------------------------------------- programme reminders: one email per person per day, inside the budget
create or replace function public.gov_dispatch_outbox(p_limit integer)
returns table (outbox_id uuid, email text, category text, programme_name text, programme_slug text)
language plpgsql security definer set search_path = '' as
$$
declare o public.gov_outbox; pr public.gov_notification_prefs; prog public.gov_programmes; v_on boolean; v_cap interval; v_email text;
  v_defer boolean; v_room integer := private.optional_email_room(); v_gap interval;
begin
  select summary_gap into v_gap from private.email_settings;
  if not private.gov_setting('notifications_enabled') then return; end if;
  -- A crash between the provider accepting a message and our report leaves a row queued: after 15 minutes it is offered again (at most 5 attempts).
  update public.gov_outbox set email_status = case when attempts >= 5 then 'failed' else 'pending' end, last_error = 'queued_timeout'
   where email_status = 'queued' and processed_at < now() - interval '15 minutes';
  -- Switched off while waiting for tomorrow's email: cancelled now, not kept for later.
  update public.gov_outbox g set email_status = 'skipped', processed_at = now()
   where g.email_status = 'pending' and g.in_app_status <> 'pending'
     and not exists (select 1 from public.gov_notification_prefs p where p.user_id = g.user_id and p.channel_email and p.email_unsubscribed_at is null);
  for o in select * from public.gov_outbox g where (in_app_status = 'pending' or (email_status = 'pending' and v_room > 0
             and not exists (select 1 from public.gov_outbox y where y.user_id = g.user_id and y.email_status in ('queued', 'sent') and y.processed_at > now() - v_gap)))
           order by created_at for update skip locked limit greatest(1, least(p_limit, 200)) loop
    select * into pr from public.gov_notification_prefs where user_id = o.user_id;
    select * into prog from public.gov_programmes where id = o.programme_id;
    v_on := case o.category when 'new_match' then coalesce(pr.new_match, true) when 'opens' then coalesce(pr.opens, true)
      when 'deadline' then coalesce(pr.deadline, true) when 'rule_change' then coalesce(pr.rule_change, true)
      when 'unavailable' then coalesce(pr.unavailable, true) else coalesce(pr.reminder, true) end;
    if prog.publication_state not in ('published', 'archived') or not v_on then
      update public.gov_outbox set in_app_status = case when in_app_status = 'pending' then 'skipped' else in_app_status end,
        email_status = case when email_status = 'pending' then 'skipped' else email_status end, processed_at = now() where id = o.id;
      continue;
    end if;
    if pr.paused_until is not null and pr.paused_until > now() then continue; end if; -- stays pending until the pause ends
    v_cap := case coalesce(pr.frequency, 'immediate') when 'daily' then interval '1 day' when 'weekly' then interval '7 days' else interval '0' end;
    v_defer := v_cap > interval '0' and exists (select 1 from public.gov_outbox x where x.user_id = o.user_id and x.id <> o.id
      and x.processed_at > now() - v_cap and (x.in_app_status = 'sent' or x.email_status in ('queued', 'sent')));
    if v_defer then continue; end if;
    if o.in_app_status = 'pending' then
      if coalesce(pr.channel_in_app, true) then
        insert into public.notifications (user_id, org_id, kind, entity_type, entity_id)
        values (o.user_id, o.org_id, 'gov.' || o.category, 'gov_programme', o.programme_id::text);
        update public.gov_outbox set in_app_status = 'sent', processed_at = now() where id = o.id;
      else
        update public.gov_outbox set in_app_status = 'skipped', processed_at = now() where id = o.id;
      end if;
    end if;
    -- One programme email per person per day (the app puts everything handed out here into one message), and none when the budget is used up.
    if o.email_status = 'pending' and (v_room <= 0 or exists (select 1 from public.gov_outbox y where y.user_id = o.user_id and y.id <> o.id
        and y.email_status in ('queued', 'sent') and y.processed_at > now() - v_gap and y.processed_at < now())) then continue; end if;
    if o.email_status = 'pending' then
      select u.email into v_email from auth.users u where u.id = o.user_id and u.email_confirmed_at is not null;
      if coalesce(pr.channel_email, false) and pr.email_unsubscribed_at is null and v_email is not null then
        update public.gov_outbox set email_status = 'queued', attempts = attempts + 1, processed_at = now() where id = o.id;
        outbox_id := o.id; email := v_email; category := o.category; programme_name := prog.name; programme_slug := prog.slug;
        return next;
      else
        update public.gov_outbox set email_status = 'skipped', processed_at = now() where id = o.id;
      end if;
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------- grants
revoke all on function private.email_paused_until(), private.optional_email_room(), private.email_item_type(text), private.notification_addressed(public.notifications)
  from public, anon, authenticated, service_role;
revoke all on function public.service_email_room(), public.service_record_email(boolean, boolean, integer, boolean), public.set_email_preferences(boolean, boolean, text),
  public.claim_activity_summaries(integer), public.mark_activity_summary(uuid, boolean, text, text) from public, anon, authenticated, service_role;
grant execute on function public.set_email_preferences(boolean, boolean, text) to authenticated;
grant execute on function public.service_email_room(), public.service_record_email(boolean, boolean, integer, boolean),
  public.claim_activity_summaries(integer), public.mark_activity_summary(uuid, boolean, text, text) to service_role;
