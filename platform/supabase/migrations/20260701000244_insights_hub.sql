-- Business Insights hub, built on the existing news system: one article table, linked to (never copying) programme records.
-- Adds article fields, links to programmes, an editor/publisher split enforced in the database, and anonymous daily counters.

insert into public.role_permissions (role, permission) values
  ('admin_editor', 'content:edit'), ('admin_content', 'content:edit'), ('admin_super', 'content:edit')
on conflict do nothing;

alter table public.news_posts drop constraint news_posts_category_check, drop constraint news_posts_status_check;
alter table public.news_posts
  add constraint news_posts_category_check check (category in ('grants', 'financing', 'equipment', 'training', 'trade_fairs', 'ai_digital',
    'news', 'policy', 'export', 'sourcing', 'guides', 'stories', 'deadlines', 'community')),
  add constraint news_posts_status_check check (status in ('draft', 'in_review', 'published', 'archived')),
  add column slug text unique check (slug ~ '^[a-z0-9-]{3,100}$'),
  add column cover_path text check (cover_path ~ '^[a-f0-9-]{36}\.(jpg|png|webp)$'),
  add column keywords text[] not null default '{}' check (cardinality(keywords) <= 12),
  add column markets text[] not null default '{}' check (cardinality(markets) <= 16 and markets <@ array['MY', 'IN', 'SG', 'ID', 'TH', 'VN', 'BN', 'CN', 'JP', 'KR', 'AE', 'SA', 'LK', 'GB', 'AU', 'US']::text[]),
  add column featured boolean not null default false,
  add column social_summary text check (char_length(social_summary) <= 280),
  add column business_slug text check (business_slug ~ '^[a-z0-9-]{2,100}$'),
  add column consent_confirmed boolean not null default false;

create function private.news_slug(p_title text, p_id uuid) returns text
language sql immutable set search_path = '' as
$$
  select coalesce(nullif(left(btrim(regexp_replace(lower(p_title), '[^a-z0-9]+', '-', 'g'), '-'), 80), ''), 'article') || '-' || left(replace(p_id::text, '-', ''), 6);
$$;
update public.news_posts set slug = private.news_slug(title, id) where slug is null;

-- Applies to every path that writes an article: the address stays stable, categories imply their followable topic, only a
-- publisher can publish or change what is already public, and a featured business needs recorded consent.
create function private.news_guard() returns trigger
language plpgsql security definer set search_path = '' as
$$
declare v_topic text;
begin
  if tg_op = 'INSERT' and new.slug is null then new.slug := private.news_slug(new.title, new.id); end if;
  if tg_op = 'UPDATE' then new.slug := old.slug; end if;
  v_topic := case new.category when 'financing' then 'financing' when 'equipment' then 'equipment' when 'trade_fairs' then 'trade_fairs'
    when 'ai_digital' then 'ai_adoption' when 'export' then 'international' when 'sourcing' then 'international' end;
  if v_topic is not null and not v_topic = any (new.tags) then new.tags := new.tags || v_topic; end if;
  if auth.uid() is not null and (new.status = 'published' or (tg_op = 'UPDATE' and old.status = 'published'))
     and not private.has_platform_permission('programme:publish') then
    perform private.raise_error('forbidden');
  end if;
  if new.status = 'published' and (new.category = 'stories' or new.business_slug is not null) and not new.consent_confirmed then
    perform private.raise_error('invalid', 'business_consent_required');
  end if;
  return new;
end;
$$;
create trigger news_guard before insert or update on public.news_posts for each row execute function private.news_guard();

create table public.news_programmes (
  post_id uuid not null references public.news_posts (id) on delete cascade,
  programme_id uuid not null references public.gov_programmes (id) on delete cascade,
  primary key (post_id, programme_id)
);
create index news_programmes_programme on public.news_programmes (programme_id);
alter table public.news_programmes enable row level security;
create policy news_programmes_staff on public.news_programmes for select to authenticated using (private.has_platform_permission('content:edit'));
grant select on public.news_programmes to authenticated;
drop policy news_posts_staff on public.news_posts;
create policy news_posts_staff on public.news_posts for select to authenticated using (private.has_platform_permission('content:edit'));

-- Anonymous daily totals: no person, address or cookie is stored.
create table public.content_stats (
  day date not null,
  post_id uuid not null references public.news_posts (id) on delete cascade,
  metric text not null check (metric in ('view', 'official_click', 'share', 'register_click', 'listing_click')),
  source text not null check (source in ('direct', 'search', 'linkedin', 'facebook', 'instagram', 'whatsapp', 'email', 'internal', 'other')),
  total integer not null default 1,
  primary key (day, post_id, metric, source)
);
alter table public.content_stats enable row level security;
create policy content_stats_none on public.content_stats for select using (false);
revoke all on public.content_stats from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('insight-covers', 'insight-covers', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Editors (not only publishers) may work on drafts.
create or replace function private.assert_news_staff() returns void
language plpgsql stable security definer set search_path = '' as
$$
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_platform_permission('content:edit') then perform private.raise_error('not_found'); end if;
end;
$$;

create or replace function public.admin_news_save(p_id uuid, p_data jsonb, p_expected_version integer) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  n public.news_posts;
  v_title text; v_summary text; v_body text; v_cat text; v_lang text; v_deadline date; v_publish timestamptz;
  v_sectors text[]; v_states text[]; v_src text; v_pub text; v_srcdate date; v_ret date;
begin
  perform private.assert_news_staff();
  if p_data is null or jsonb_typeof(p_data) <> 'object' then perform private.raise_error('invalid', 'invalid_data'); end if;
  v_title := btrim(coalesce(p_data ->> 'title', '')); v_summary := btrim(coalesce(p_data ->> 'summary', '')); v_body := btrim(coalesce(p_data ->> 'body', ''));
  v_cat := p_data ->> 'category'; v_lang := coalesce(nullif(p_data ->> 'language', ''), 'en');
  begin
    v_deadline := nullif(p_data ->> 'deadline_on', '')::date;
    v_publish := nullif(p_data ->> 'publish_at', '')::timestamptz;
    v_sectors := coalesce(array(select btrim(x) from jsonb_array_elements_text(coalesce(p_data -> 'sectors', '[]'::jsonb)) x where btrim(x) ~ '^[a-z0-9-]{2,40}$'), '{}');
    v_states := coalesce(array(select btrim(x) from jsonb_array_elements_text(coalesce(p_data -> 'states', '[]'::jsonb)) x where btrim(x) <> '' and char_length(btrim(x)) <= 40), '{}');
  exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or invalid_parameter_value then
    perform private.raise_error('invalid', 'invalid_data');
  end;
  v_src := nullif(btrim(coalesce(p_data ->> 'source_url', '')), '');
  v_pub := nullif(btrim(coalesce(p_data ->> 'publisher', '')), '');
  begin
    v_srcdate := nullif(p_data ->> 'source_published_on', '')::date;
    v_ret := nullif(p_data ->> 'retrieved_on', '')::date;
  exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or invalid_parameter_value then
    perform private.raise_error('invalid', 'invalid_data');
  end;
  if (v_src is not null and (v_src !~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:443)?(/[^[:space:]<>"]*)?$' or char_length(v_src) > 500))
     or (v_pub is not null and char_length(v_pub) > 120) or (v_src is not null and v_pub is null) then
    perform private.raise_error('invalid', 'invalid_source');
  end if;
  if char_length(v_title) not between 3 and 160 or char_length(v_summary) not between 10 and 400 or char_length(v_body) not between 10 and 20000
     or v_cat not in ('grants', 'financing', 'equipment', 'training', 'trade_fairs', 'ai_digital', 'news', 'policy', 'export', 'sourcing', 'guides', 'stories', 'deadlines', 'community')
     or v_lang not in ('en', 'ta', 'ms') then
    perform private.raise_error('invalid', 'invalid_data');
  end if;
  if p_id is null then
    insert into public.news_posts (title, summary, body, category, sectors, states, language, deadline_on, publish_at, author_id, source_url, publisher, source_published_on, retrieved_on, consent_confirmed)
    values (v_title, v_summary, v_body, v_cat, v_sectors, v_states, v_lang, v_deadline, v_publish, auth.uid(), v_src, v_pub, v_srcdate, v_ret, coalesce((p_data ->> 'consent_confirmed') = 'true', false)) returning * into n;
    perform private.write_audit('news.created', null, 'news_post', n.id::text, jsonb_build_object('category', v_cat));
  else
    select * into n from public.news_posts where id = p_id for update;
    if n.id is null then perform private.raise_error('not_found'); end if;
    if n.version <> p_expected_version then perform private.raise_error('conflict', 'stale_version'); end if;
    update public.news_posts set title = v_title, summary = v_summary, body = v_body, category = v_cat, sectors = v_sectors, states = v_states,
      language = v_lang, deadline_on = v_deadline, publish_at = v_publish, source_url = v_src, publisher = v_pub, source_published_on = v_srcdate, retrieved_on = v_ret,
      consent_confirmed = case when p_data ? 'consent_confirmed' then (p_data ->> 'consent_confirmed') = 'true' else consent_confirmed end,
      version = version + 1, updated_at = now()
    where id = p_id returning * into n;
    perform private.write_audit('news.updated', null, 'news_post', n.id::text, jsonb_build_object('category', v_cat));
  end if;
  return jsonb_build_object('id', n.id, 'version', n.version, 'status', n.status);
end;
$$;

create or replace function public.admin_news_set_status(p_id uuid, p_status text, p_publish_at timestamptz, p_expected_version integer) returns void
language plpgsql security definer set search_path = '' as
$$
declare n public.news_posts;
begin
  perform private.assert_news_staff();
  if p_status not in ('draft', 'in_review', 'published', 'archived') then perform private.raise_error('invalid', 'state'); end if;
  select * into n from public.news_posts where id = p_id for update;
  if n.id is null then perform private.raise_error('not_found'); end if;
  if n.version <> p_expected_version then perform private.raise_error('conflict', 'stale_version'); end if;
  update public.news_posts set status = p_status,
    publish_at = case when p_status = 'published' then coalesce(p_publish_at, now()) else publish_at end,
    version = version + 1, updated_at = now() where id = p_id;
  perform private.write_audit('news.' || p_status, null, 'news_post', p_id::text, '{}'::jsonb);
end;
$$;

-- The fields added for the hub. Does not change the version, so it can follow admin_news_save in the same request.
create function public.admin_insight_save(p_id uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  perform private.assert_news_staff();
  update public.news_posts set
    keywords = array(select btrim(x) from jsonb_array_elements_text(coalesce(p_data -> 'keywords', '[]'::jsonb)) x where char_length(btrim(x)) between 2 and 30 limit 12),
    markets = array(select x from jsonb_array_elements_text(coalesce(p_data -> 'markets', '[]'::jsonb)) x),
    featured = coalesce((p_data ->> 'featured')::boolean, false),
    social_summary = nullif(btrim(coalesce(p_data ->> 'social_summary', '')), ''),
    business_slug = nullif(btrim(coalesce(p_data ->> 'business_slug', '')), ''),
    consent_confirmed = coalesce((p_data ->> 'consent_confirmed')::boolean, false),
    cover_path = case when p_data ? 'cover_path' then nullif(p_data ->> 'cover_path', '') else cover_path end,
    updated_at = now()
  where id = p_id;
  if not found then perform private.raise_error('not_found'); end if;
  delete from public.news_programmes where post_id = p_id;
  insert into public.news_programmes (post_id, programme_id)
  select p_id, g.id from public.gov_programmes g
  where g.id::text in (select x from jsonb_array_elements_text(coalesce(p_data -> 'programme_ids', '[]'::jsonb)) x limit 5);
exception when check_violation or invalid_text_representation then
  perform private.raise_error('invalid', 'invalid_data');
end;
$$;

create function public.admin_insight_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
begin
  perform private.assert_news_staff();
  return jsonb_build_object(
    'programme_ids', coalesce((select jsonb_agg(programme_id) from public.news_programmes where post_id = p_id), '[]'::jsonb),
    'programmes', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) order by g.name) from public.gov_programmes g
      where g.publication_state = 'published' or g.id in (select l.programme_id from public.news_programmes l where l.post_id = p_id)), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('action', a.action, 'at', a.at) order by a.at desc)
      from (select action, at from public.audit_log where entity_type = 'news_post' and entity_id = p_id::text order by at desc limit 20) a), '[]'::jsonb),
    'stats', coalesce((select jsonb_agg(jsonb_build_object('metric', s.metric, 'source', s.source, 'total', s.total) order by s.metric, s.total desc)
      from (select metric, source, sum(total)::integer total from public.content_stats where post_id = p_id and day > current_date - 90 group by metric, source) s), '[]'::jsonb));
end;
$$;

-- One published article by address or id, with the addresses of its published programmes and a few related articles.
create function public.insight_get(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare n public.news_posts;
begin
  select * into n from public.news_posts where slug = p_key or id::text = p_key limit 1;
  if n.id is null or not private.news_visible(n) then perform private.raise_error('not_found'); end if;
  return jsonb_build_object('id', n.id, 'slug', n.slug, 'title', n.title, 'summary', n.summary, 'body', n.body, 'category', n.category, 'tags', n.tags,
    'sectors', n.sectors, 'states', n.states, 'markets', n.markets, 'keywords', n.keywords, 'language', n.language, 'deadline_on', n.deadline_on,
    'source_url', n.source_url, 'publisher', n.publisher, 'source_published_on', n.source_published_on, 'retrieved_on', n.retrieved_on,
    'published_at', coalesce(n.publish_at, n.created_at), 'updated_at', n.updated_at, 'cover_path', n.cover_path, 'social_summary', n.social_summary,
    'business_slug', case when n.consent_confirmed then n.business_slug end,
    'saved', auth.uid() is not null and exists (select 1 from public.news_saved s where s.post_id = n.id and s.user_id = auth.uid()),
    'programmes', coalesce((select jsonb_agg(g.slug order by g.name) from public.news_programmes l join public.gov_programmes g on g.id = l.programme_id
      where l.post_id = n.id and g.publication_state = 'published'), '[]'::jsonb),
    'related', coalesce((select jsonb_agg(jsonb_build_object('slug', r.slug, 'title', r.title, 'category', r.category) order by r.score desc, r.at desc)
      from (select o.slug, o.title, o.category, coalesce(o.publish_at, o.created_at) at,
              (o.category = n.category)::int * 2 + (o.tags && n.tags)::int + (o.sectors && n.sectors)::int score
            from public.news_posts o where o.id <> n.id and o.language = n.language and private.news_visible(o)
              and (o.category = n.category or o.tags && n.tags or o.sectors && n.sectors)
            order by score desc, at desc limit 4) r), '[]'::jsonb));
end;
$$;

create or replace function public.news_list(p_category text, p_language text, p_sector text, p_state text, p_saved_only boolean, p_limit integer, p_offset integer) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50); v_off integer := least(greatest(coalesce(p_offset, 0), 0), 1000); v_total integer; v_items jsonb;
begin
  if p_category is not null and p_category !~ '^[a-z_]{3,20}$' then perform private.raise_error('invalid', 'invalid_data'); end if;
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
    coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'slug', x.slug, 'title', x.title, 'summary', x.summary, 'category', x.category, 'tags', x.tags, 'sectors', x.sectors,
      'states', x.states, 'markets', x.markets, 'featured', x.featured, 'cover_path', x.cover_path, 'language', x.language, 'deadline_on', x.deadline_on, 'publisher', x.publisher,
      'source_published_on', x.source_published_on, 'published_at', coalesce(x.publish_at, x.created_at),
      'programmes', coalesce((select jsonb_agg(g.slug) from public.news_programmes l join public.gov_programmes g on g.id = l.programme_id where l.post_id = x.id and g.publication_state = 'published'), '[]'::jsonb),
      'saved', auth.uid() is not null and exists (select 1 from public.news_saved s where s.post_id = x.id and s.user_id = auth.uid())) order by coalesce(x.publish_at, x.created_at) desc, x.id)
      from (select * from base order by coalesce(publish_at, created_at) desc, id offset v_off limit v_limit) x), '[]'::jsonb)
  into v_total, v_items;
  return jsonb_build_object('total', v_total, 'items', v_items);
end;
$$;

create function public.insights_search(p_query text, p_language text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare v_q text := btrim(coalesce(p_query, ''));
begin
  if char_length(v_q) not between 2 and 80 then return '[]'::jsonb; end if;
  v_q := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'slug', x.slug, 'title', x.title, 'summary', x.summary, 'category', x.category, 'tags', x.tags,
      'sectors', x.sectors, 'states', x.states, 'markets', x.markets, 'featured', x.featured, 'cover_path', x.cover_path, 'language', x.language, 'deadline_on', x.deadline_on,
      'publisher', x.publisher, 'published_at', x.at,
      'programmes', coalesce((select jsonb_agg(g.slug) from public.news_programmes l join public.gov_programmes g on g.id = l.programme_id where l.post_id = x.id and g.publication_state = 'published'), '[]'::jsonb),
      'saved', auth.uid() is not null and exists (select 1 from public.news_saved s where s.post_id = x.id and s.user_id = auth.uid())) order by x.at desc)
    from (select n.*, coalesce(n.publish_at, n.created_at) at from public.news_posts n
          where private.news_visible(n) and (p_language is null or n.language = p_language)
            and (n.title ilike v_q or n.summary ilike v_q or n.body ilike v_q or array_to_string(n.keywords, ' ') ilike v_q)
          order by coalesce(n.publish_at, n.created_at) desc limit least(greatest(coalesce(p_limit, 20), 1), 30)) x), '[]'::jsonb);
end;
$$;

-- Digest: the new categories without their own topic count as community news.
create or replace function public.news_digest_items(p_since timestamptz, p_language text, p_topics text[], p_sectors text[], p_states text[]) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.slug, 'title', x.title, 'summary', x.summary, 'category', x.category) order by x.at desc), '[]'::jsonb)
  from (select n.slug, n.title, n.summary, n.category, coalesce(n.publish_at, n.created_at) at from public.news_posts n
        where private.news_visible(n) and coalesce(n.publish_at, n.created_at) >= p_since and n.language = p_language
          and (n.category = any (p_topics) or n.tags && p_topics or (n.category in ('news', 'policy', 'guides', 'stories') and 'community' = any (p_topics)))
          and (n.deadline_on is null or n.deadline_on >= current_date)
          and (cardinality(n.sectors) = 0 or cardinality(p_sectors) = 0 or n.sectors && p_sectors)
          and (cardinality(n.states) = 0 or cardinality(p_states) = 0 or n.states && p_states)
        order by coalesce(n.publish_at, n.created_at) desc limit 8) x;
$$;

create function public.stats_record(p_post uuid, p_metric text, p_source text) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  insert into public.content_stats (day, post_id, metric, source)
  select current_date, n.id, p_metric, p_source from public.news_posts n where n.id = p_post and private.news_visible(n)
  on conflict (day, post_id, metric, source) do update set total = public.content_stats.total + 1;
exception when check_violation then
  null;
end;
$$;

revoke all on function private.news_slug(text, uuid), private.news_guard() from public, anon, authenticated, service_role;
revoke all on function public.admin_insight_save(uuid, jsonb), public.admin_insight_detail(uuid), public.insight_get(text),
  public.insights_search(text, text, integer), public.stats_record(uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_insight_save(uuid, jsonb), public.admin_insight_detail(uuid) to authenticated;
grant execute on function public.insight_get(text), public.insights_search(text, text, integer) to anon, authenticated;
grant execute on function public.stats_record(uuid, text, text) to service_role;
