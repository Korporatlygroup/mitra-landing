-- Subscriptions: followable topics, news tags, fortnightly digests, personalised digest content, one-click unsubscribe and
-- bounce/complaint suppression. Additive: existing function signatures keep working, so the previous application version can
-- still run against this schema.

alter table public.news_prefs
  add column equipment boolean not null default false,
  add column financing boolean not null default false,
  add column trade_fairs boolean not null default false,
  add column ai_adoption boolean not null default false,
  add column international boolean not null default false,
  add column digest_frequency text not null default 'weekly' check (digest_frequency in ('weekly', 'fortnightly')),
  add column email_consent_at timestamptz,
  add column unsubscribe_token uuid not null default gen_random_uuid() unique;

alter table public.news_posts
  add column tags text[] not null default '{}'
    check (tags <@ array['equipment', 'financing', 'trade_fairs', 'ai_adoption', 'international']::text[]);

create table public.email_suppressions (
  email text primary key check (email = lower(email)),
  reason text not null check (reason in ('bounced', 'complained')),
  created_at timestamptz not null default now()
);
alter table public.email_suppressions enable row level security;
revoke all on public.email_suppressions from public, anon, authenticated;
create policy email_suppressions_none on public.email_suppressions for select using (false); -- nobody reads it directly

create or replace function public.news_get_prefs() returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare p public.news_prefs;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  select * into p from public.news_prefs where user_id = auth.uid();
  if p.user_id is null then
    return jsonb_build_object('grants', true, 'training', true, 'deadlines', true, 'community', true, 'equipment', false, 'financing', false,
      'trade_fairs', false, 'ai_adoption', false, 'international', false, 'weekly_email', false, 'digest_frequency', 'weekly', 'language', 'en');
  end if;
  return to_jsonb(p) - 'user_id' - 'updated_at' - 'unsubscribe_token' - 'email_consent_at';
end;
$$;

create or replace function public.news_set_prefs(p_data jsonb) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then perform private.raise_error('invalid', 'invalid_data'); end if;
  if p_data ? 'language' and (p_data ->> 'language') not in ('en', 'ta', 'ms') then perform private.raise_error('invalid', 'invalid_data'); end if;
  if p_data ? 'digest_frequency' and (p_data ->> 'digest_frequency') not in ('weekly', 'fortnightly') then perform private.raise_error('invalid', 'invalid_data'); end if;
  insert into public.news_prefs (user_id) values (auth.uid()) on conflict do nothing;
  update public.news_prefs set
    grants = coalesce((p_data ->> 'grants')::boolean, grants),
    training = coalesce((p_data ->> 'training')::boolean, training),
    deadlines = coalesce((p_data ->> 'deadlines')::boolean, deadlines),
    community = coalesce((p_data ->> 'community')::boolean, community),
    equipment = coalesce((p_data ->> 'equipment')::boolean, equipment),
    financing = coalesce((p_data ->> 'financing')::boolean, financing),
    trade_fairs = coalesce((p_data ->> 'trade_fairs')::boolean, trade_fairs),
    ai_adoption = coalesce((p_data ->> 'ai_adoption')::boolean, ai_adoption),
    international = coalesce((p_data ->> 'international')::boolean, international),
    -- The moment of explicit consent is kept; switching the email off clears it.
    email_consent_at = case when p_data ->> 'weekly_email' = 'true' and not weekly_email then now()
                            when p_data ->> 'weekly_email' = 'false' then null else email_consent_at end,
    weekly_email = coalesce((p_data ->> 'weekly_email')::boolean, weekly_email),
    digest_frequency = coalesce(p_data ->> 'digest_frequency', digest_frequency),
    language = coalesce(p_data ->> 'language', language),
    updated_at = now()
  where user_id = auth.uid();
exception when invalid_text_representation then
  perform private.raise_error('invalid', 'invalid_data');
end;
$$;

create function public.admin_news_tags(p_id uuid) returns text[]
language plpgsql stable security definer set search_path = '' as
$$
begin
  perform private.assert_news_staff();
  return coalesce((select tags from public.news_posts where id = p_id), '{}');
end;
$$;

create function public.admin_news_set_tags(p_id uuid, p_tags text[]) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  perform private.assert_news_staff();
  update public.news_posts set tags = coalesce(p_tags, '{}'), updated_at = now() where id = p_id;
  if not found then perform private.raise_error('not_found'); end if;
  perform private.write_audit('news.tagged', null, 'news_post', p_id::text, jsonb_build_object('tags', p_tags));
exception when check_violation then
  perform private.raise_error('invalid', 'invalid_data');
end;
$$;

create or replace function public.news_list(p_category text, p_language text, p_sector text, p_state text, p_saved_only boolean, p_limit integer, p_offset integer) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50); v_off integer := least(greatest(coalesce(p_offset, 0), 0), 1000); v_total integer; v_items jsonb;
begin
  if p_category is not null and p_category not in ('grants', 'training', 'deadlines', 'community', 'equipment', 'financing', 'trade_fairs', 'ai_adoption', 'international') then
    perform private.raise_error('invalid', 'invalid_data'); end if;
  if p_language is not null and p_language not in ('en', 'ta', 'ms') then perform private.raise_error('invalid', 'invalid_data'); end if;
  if coalesce(p_saved_only, false) and auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  with base as (
    select n.* from public.news_posts n
    where private.news_visible(n)
      and (p_category is null or n.category = p_category or p_category = any (n.tags))
      and (p_language is null or n.language = p_language)
      and (p_sector is null or cardinality(n.sectors) = 0 or p_sector = any (n.sectors))
      and (p_state is null or cardinality(n.states) = 0 or p_state = any (n.states))
      and (not coalesce(p_saved_only, false) or exists (select 1 from public.news_saved s where s.post_id = n.id and s.user_id = auth.uid()))
  )
  select (select count(*) from base),
    coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'summary', x.summary, 'category', x.category, 'tags', x.tags, 'sectors', x.sectors,
      'states', x.states, 'language', x.language, 'deadline_on', x.deadline_on, 'publisher', x.publisher, 'source_published_on', x.source_published_on, 'published_at', coalesce(x.publish_at, x.created_at),
      'saved', auth.uid() is not null and exists (select 1 from public.news_saved s where s.post_id = x.id and s.user_id = auth.uid())) order by coalesce(x.publish_at, x.created_at) desc, x.id)
      from (select * from base order by coalesce(publish_at, created_at) desc, id offset v_off limit v_limit) x), '[]'::jsonb)
  into v_total, v_items;
  return jsonb_build_object('total', v_total, 'items', v_items);
end;
$$;

-- Digest recipients: consented, confirmed, not suppressed, and not already emailed inside their own period (frequency limit).
create or replace function public.news_digest_candidates() returns jsonb
language sql stable security definer set search_path = '' as
$$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'email', u.email, 'language', p.language, 'frequency', p.digest_frequency,
    'token', p.unsubscribe_token, 'last_sent', (select max(d.claimed_at) from public.news_digests d where d.user_id = p.user_id), 'sectors', coalesce(b.sectors, '{}'), 'states', coalesce(b.states, '{}'),
    'topics', array_remove(array[case when p.grants then 'grants' end, case when p.training then 'training' end,
      case when p.deadlines then 'deadlines' end, case when p.community then 'community' end, case when p.equipment then 'equipment' end,
      case when p.financing then 'financing' end, case when p.trade_fairs then 'trade_fairs' end, case when p.ai_adoption then 'ai_adoption' end,
      case when p.international then 'international' end], null))), '[]'::jsonb)
  from public.news_prefs p
  join auth.users u on u.id = p.user_id
  left join lateral (
    select array_remove(array_agg(distinct c.slug), null) sectors, array_remove(array_agg(distinct bp.state), null) states
    from public.memberships m
    join public.business_profiles bp on bp.org_id = m.org_id
    left join public.business_categories c on c.id = bp.category_id
    where m.user_id = p.user_id and m.status = 'active'
  ) b on true
  where p.weekly_email and u.email is not null and u.email_confirmed_at is not null
    and not exists (select 1 from public.email_suppressions s where s.email = lower(u.email))
    and not exists (select 1 from public.news_digests d where d.user_id = p.user_id
      and d.claimed_at > now() - case p.digest_frequency when 'fortnightly' then interval '13 days' else interval '6 days' end);
$$;

create function public.news_digest_items(p_since timestamptz, p_language text, p_topics text[], p_sectors text[], p_states text[]) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'summary', x.summary, 'category', x.category) order by x.at desc), '[]'::jsonb)
  from (select n.id, n.title, n.summary, n.category, coalesce(n.publish_at, n.created_at) at from public.news_posts n
        where private.news_visible(n) and coalesce(n.publish_at, n.created_at) >= p_since and n.language = p_language
          and (n.category = any (p_topics) or n.tags && p_topics)
          and (cardinality(n.sectors) = 0 or cardinality(p_sectors) = 0 or n.sectors && p_sectors)
          and (cardinality(n.states) = 0 or cardinality(p_states) = 0 or n.states && p_states)
        order by coalesce(n.publish_at, n.created_at) desc limit 8) x;
$$;

-- The unsubscribe token for an address, or null when the address must not be emailed.
create function public.email_recipient(p_email text) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare v_user uuid; v_token uuid;
begin
  if exists (select 1 from public.email_suppressions where email = lower(p_email)) then return null; end if;
  select id into v_user from auth.users where lower(email) = lower(p_email) limit 1;
  if v_user is null then return null; end if;
  insert into public.news_prefs (user_id) values (v_user) on conflict do nothing;
  select unsubscribe_token into v_token from public.news_prefs where user_id = v_user;
  return v_token;
end;
$$;

-- Stops every optional email (digest and programme alerts). Account and order emails are not affected.
create function public.email_unsubscribe(p_token uuid) returns boolean
language plpgsql security definer set search_path = '' as
$$
declare v_user uuid;
begin
  update public.news_prefs set weekly_email = false, email_consent_at = null, updated_at = now() where unsubscribe_token = p_token returning user_id into v_user;
  if v_user is null then return false; end if;
  update public.gov_notification_prefs set channel_email = false, email_unsubscribed_at = now(), updated_at = now() where user_id = v_user;
  return true;
end;
$$;

create function public.email_suppress(p_email text, p_reason text) returns void
language sql security definer set search_path = '' as
$$
  insert into public.email_suppressions (email, reason) values (lower(p_email), p_reason)
  on conflict (email) do update set reason = case when excluded.reason = 'complained' then 'complained' else public.email_suppressions.reason end;
$$;

revoke all on function public.admin_news_tags(uuid), public.admin_news_set_tags(uuid, text[]), public.news_digest_items(timestamptz, text, text[], text[], text[]),
  public.email_recipient(text), public.email_unsubscribe(uuid), public.email_suppress(text, text) from public, anon, authenticated;
grant execute on function public.admin_news_tags(uuid), public.admin_news_set_tags(uuid, text[]) to authenticated;
grant execute on function public.news_digest_items(timestamptz, text, text[], text[], text[]), public.email_recipient(text),
  public.email_unsubscribe(uuid), public.email_suppress(text, text) to service_role;
