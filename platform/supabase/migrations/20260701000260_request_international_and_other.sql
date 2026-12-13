-- International customer requests and the "Other" category label. Additive: every existing request is a Malaysian request in MYR
-- (target_country defaults to 'MY'), so no row changes. Amounts are never converted between currencies.
-- Delivery: Malaysia uses the existing state column; other countries use a region (India: its states and union territories, checked
-- here; elsewhere free text). target_district stays the city or delivery location.

create function private.valid_region(p_country text, p_region text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case when p_region is null then true
    when p_country = 'IN' then p_region = any (array['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal']::text[])
    else true end
$$;

create function private.valid_request_currency(p_code text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select p_code is not null and p_code = any (array['MYR', 'INR', 'USD', 'SGD', 'EUR', 'GBP', 'AUD', 'AED', 'CNY', 'JPY', 'IDR', 'THB', 'LKR', 'SAR', 'BND', 'HKD', 'VND', 'BDT', 'CAD', 'CHF', 'NZD', 'KRW']::text[]) $$;

revoke all on function private.valid_region(text, text), private.valid_request_currency(text) from public, anon, authenticated, service_role;

alter table public.buyer_requests
  add column target_country text not null default 'MY' check (private.valid_country(target_country)),
  add column target_region text check (char_length(target_region) between 1 and 80),
  add column sourcing_requirements text check (char_length(sourcing_requirements) <= 1000),
  add column custom_category text check (char_length(custom_category) between 2 and 80),
  add constraint buyer_requests_place check ((target_country = 'MY' and target_region is null) or (target_country <> 'MY' and target_state is null)),
  add constraint buyer_requests_region_valid check (private.valid_region(target_country, target_region));

alter table public.buyer_requests drop constraint buyer_requests_currency_check;
alter table public.buyer_requests add constraint buyer_requests_currency_check check (private.valid_request_currency(currency::text));

-- "A sent request is complete" now accepts a region instead of a state outside Malaysia. The old unnamed check is found by its text.
do $$
declare
  v_name text;
begin
  select c.conname into strict v_name from pg_constraint c
  where c.conrelid = 'public.buyer_requests'::regclass and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%target_state IS NOT NULL%';
  execute format('alter table public.buyer_requests drop constraint %I', v_name);
end;
$$;
alter table public.buyer_requests add constraint buyer_requests_complete_when_sent check (status = 'draft'
  or (title is not null and category_id is not null and description is not null
      and case when target_country = 'MY' then target_state is not null else target_region is not null end));

-- Contact details are also refused in the new public text fields of a request that sellers can find.
create or replace function private.request_public_text_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Best effort, not a guarantee: line breaks, tabs, no-break and zero-width spaces count as spaces; a full-width @ counts as @.
  v_txt text := lower(translate(coalesce(new.title, '') || ' ' || coalesce(new.description, '') || ' ' || coalesce(new.target_district, '')
                                 || ' ' || coalesce(new.unit, '') || ' ' || coalesce(new.custom_category, '') || ' ' || coalesce(new.target_region, '')
                                 || ' ' || coalesce(new.sourcing_requirements, ''),
                                E'\n\r\t\u00a0\u200b\uff20', '     @'));
begin
  if new.visibility = 'eligible_sellers' and new.status = 'open' and old.status = 'draft' then
    if v_txt ~ '[a-z0-9._%+-]+\s?@\s?[a-z0-9-]+(\s?\.\s?|\s?dot\s?)[a-z]{2,}'
       or v_txt ~ '(\d[\s().\-/_]{0,3}){9,}'
       or v_txt ~ '(wa\.me|t\.me|whatsapp|telegram|https?://|www\.)' then
      perform private.raise_error('invalid', 'contact_in_public_text');
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.save_request_draft(p_org uuid, p_request uuid, p_key text, p_data jsonb, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r public.buyer_requests;
  v_type public.org_type;
  v_cat uuid;
  v_title text;
  v_desc text;
  v_state text;
  v_district text;
  v_qty text;
  v_unit text;
  v_needed text;
  v_bmin text;
  v_bmax text;
  v_share boolean;
  v_phone text;
  v_email text;
  v_country text;
  v_region text;
  v_currency text;
  v_sourcing text;
  v_custom text;
  k text;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_permission(p_org, 'request:post') then perform private.raise_error('forbidden'); end if;
  select o.type into v_type from public.organisations o where o.id = p_org;
  if v_type not in ('business', 'buyer') then perform private.raise_error('invalid', 'invalid_org_type'); end if;
  perform private.require_consent();
  perform private.check_rate_limit('reqdraft:' || v_user, 200, interval '1 hour');
  if p_data is null or jsonb_typeof(p_data) <> 'object' then perform private.raise_error('invalid', 'invalid_data'); end if;
  for k in select jsonb_object_keys(p_data) loop
    if k not in ('title', 'category_slug', 'description', 'target_state', 'target_district', 'quantity', 'unit', 'needed_by',
                 'budget_min', 'budget_max', 'share_contact', 'contact_phone', 'contact_email',
                 'target_country', 'target_region', 'currency', 'sourcing_requirements', 'category_other') then
      perform private.raise_error('invalid', 'invalid_data');
    end if;
  end loop;

  if p_request is null then
    if p_key is null or char_length(p_key) not between 8 and 80 then perform private.raise_error('invalid', 'invalid_data'); end if;
    select * into r from public.buyer_requests where buyer_org_id = p_org and idempotency_key = p_key for update;
    if r.id is null then
      if (select count(*) from public.buyer_requests x where x.buyer_org_id = p_org and x.status = 'draft') >= 10 then
        perform private.raise_error('conflict', 'draft_limit_reached');
      end if;
      insert into public.buyer_requests (buyer_org_id, created_by, idempotency_key) values (p_org, v_user, p_key) returning * into r;
    elsif r.status <> 'draft' then
      return jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status);
    end if;
  else
    select * into r from public.buyer_requests where id = p_request and buyer_org_id = p_org for update;
    if r.id is null then perform private.raise_error('not_found'); end if;
    if r.status <> 'draft' then perform private.raise_error('conflict', 'request_not_editable'); end if;
    if p_expected_version is distinct from r.version then perform private.raise_error('conflict', 'stale_version'); end if;
  end if;

  v_cat := r.category_id;
  if p_data ? 'category_slug' then
    if nullif(p_data ->> 'category_slug', '') is null then v_cat := null;
    else
      select c.id into v_cat from public.business_categories c where c.slug = p_data ->> 'category_slug' and c.active;
      if v_cat is null then perform private.raise_error('invalid', 'invalid_category'); end if;
    end if;
  end if;
  v_title := case when p_data ? 'title' then private.clean_text(p_data ->> 'title', 5, 140, 'invalid_title') else r.title end;
  v_desc := case when p_data ? 'description' then private.clean_text(p_data ->> 'description', 1, 2000, 'invalid_description') else r.description end;
  -- Delivery country: Malaysia keeps the state list; elsewhere a region (India: its states and union territories).
  v_country := case when p_data ? 'target_country' then upper(coalesce(nullif(btrim(coalesce(p_data ->> 'target_country', '')), ''), 'MY')) else r.target_country end;
  if not private.valid_country(v_country) then perform private.raise_error('invalid', 'invalid_country'); end if;
  v_state := case when p_data ? 'target_state' then nullif(btrim(p_data ->> 'target_state'), '') else r.target_state end;
  v_region := case when p_data ? 'target_region' then private.clean_text(p_data ->> 'target_region', 1, 80, 'invalid_region') else r.target_region end;
  if v_country = 'MY' then
    v_region := null;
    if v_state is not null and not private.valid_state(v_state) then perform private.raise_error('invalid', 'invalid_state'); end if;
  else
    v_state := null;
    -- a region kept from another country is dropped, one that is sent now must be valid
    if v_country is distinct from r.target_country and not (p_data ? 'target_region') then v_region := null; end if;
    if v_region is not null and not private.valid_region(v_country, v_region) then perform private.raise_error('invalid', 'invalid_region'); end if;
  end if;
  v_currency := case when p_data ? 'currency' then upper(coalesce(nullif(btrim(coalesce(p_data ->> 'currency', '')), ''), 'MYR')) else r.currency::text end;
  if not private.valid_request_currency(v_currency) then perform private.raise_error('invalid', 'invalid_currency'); end if;
  v_sourcing := case when p_data ? 'sourcing_requirements' then private.clean_text(p_data ->> 'sourcing_requirements', 1, 1000, 'invalid_sourcing_requirements') else r.sourcing_requirements end;
  -- "Other" must say what it is. The text is a label on this request only; it never becomes a category.
  v_custom := case when p_data ? 'category_other' then private.clean_text(p_data ->> 'category_other', 2, 80, 'invalid_category_other') else r.custom_category end;
  if v_cat is null or v_cat <> (select c.id from public.business_categories c where c.slug = 'other') then
    v_custom := null;
  elsif v_custom is null and (p_data ? 'category_slug' or p_data ? 'category_other') then
    perform private.raise_error('invalid', 'category_other_required');
  end if;
  v_district := case when p_data ? 'target_district' then private.clean_text(p_data ->> 'target_district', 1, 80, 'invalid_district') else r.target_district end;
  v_qty := case when p_data ? 'quantity' then nullif(btrim(coalesce(p_data ->> 'quantity', '')), '') else r.quantity::text end;
  if v_qty is not null and (v_qty !~ '^[0-9]{1,11}(\.[0-9]{1,3})?$' or v_qty::numeric <= 0) then perform private.raise_error('invalid', 'invalid_quantity'); end if;
  v_unit := case when p_data ? 'unit' then private.clean_text(p_data ->> 'unit', 1, 30, 'invalid_unit') else r.unit end;
  v_needed := case when p_data ? 'needed_by' then nullif(btrim(coalesce(p_data ->> 'needed_by', '')), '') else r.needed_by::text end;
  if v_needed is not null and (v_needed !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then perform private.raise_error('invalid', 'invalid_date'); end if;
  if v_needed is not null then
    begin
      perform v_needed::date;
    exception when others then perform private.raise_error('invalid', 'invalid_date');
    end;
  end if;
  v_bmin := case when p_data ? 'budget_min' then nullif(btrim(coalesce(p_data ->> 'budget_min', '')), '') else r.budget_min::text end;
  v_bmax := case when p_data ? 'budget_max' then nullif(btrim(coalesce(p_data ->> 'budget_max', '')), '') else r.budget_max::text end;
  if (v_bmin is not null and v_bmin !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$') or (v_bmax is not null and v_bmax !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$')
     or (v_bmin is not null and v_bmax is not null and v_bmax::numeric < v_bmin::numeric) then
    perform private.raise_error('invalid', 'invalid_budget');
  end if;
  if p_data ? 'share_contact' then
    if jsonb_typeof(p_data -> 'share_contact') <> 'boolean' then perform private.raise_error('invalid', 'invalid_data'); end if;
    v_share := (p_data ->> 'share_contact')::boolean;
  else
    v_share := r.share_contact;
  end if;

  update public.buyer_requests set category_id = v_cat, title = v_title, description = v_desc, target_state = v_state,
    target_district = v_district, quantity = v_qty::numeric, unit = v_unit, needed_by = v_needed::date,
    budget_min = v_bmin::numeric, budget_max = v_bmax::numeric,
    target_country = v_country, target_region = v_region, currency = v_currency, sourcing_requirements = v_sourcing, custom_category = v_custom, share_contact = v_share, version = r.version + 1, updated_at = now()
  where id = r.id;

  if p_data ? 'contact_phone' or p_data ? 'contact_email' then
    select p.contact_phone, p.contact_email into v_phone, v_email from public.buyer_request_private p where p.request_id = r.id;
    if p_data ? 'contact_phone' then
      v_phone := private.clean_text(p_data ->> 'contact_phone', 1, 20, 'invalid_phone');
      if v_phone is not null and v_phone !~ '^\+?[0-9 ()-]{7,20}$' then perform private.raise_error('invalid', 'invalid_phone'); end if;
    end if;
    if p_data ? 'contact_email' then
      v_email := lower(private.clean_text(p_data ->> 'contact_email', 1, 254, 'invalid_email'));
      if not private.valid_email(v_email) then perform private.raise_error('invalid', 'invalid_email'); end if;
    end if;
    insert into public.buyer_request_private (request_id, contact_phone, contact_email) values (r.id, v_phone, v_email)
    on conflict (request_id) do update set contact_phone = excluded.contact_phone, contact_email = excluded.contact_email, updated_at = now();
  end if;
  return jsonb_build_object('id', r.id, 'version', r.version + 1, 'status', 'draft');
end;
$$;

create or replace function public.submit_request(p_request uuid, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r public.buyer_requests;
  p public.buyer_request_private;
  v_n integer;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  perform private.sweep_requests();
  select * into r from public.buyer_requests where id = p_request for update;
  if r.id is null or not private.has_permission(r.buyer_org_id, 'request:post') then perform private.raise_error('not_found'); end if;
  if r.status = 'open' then -- retry-safe
    return jsonb_build_object('id', r.id, 'status', 'open', 'candidates', (select count(*) from public.request_seller_matches m where m.request_id = r.id));
  end if;
  if r.status <> 'draft' then perform private.raise_error('conflict', 'request_not_editable'); end if;
  if p_expected_version is distinct from r.version then perform private.raise_error('conflict', 'stale_version'); end if;
  perform private.require_consent();
  perform private.check_rate_limit('reqsubmit:' || v_user, 10, interval '1 day');

  if r.title is null or r.category_id is null or coalesce(char_length(r.description), 0) < 20
     or (r.target_country = 'MY' and r.target_state is null) or (r.target_country <> 'MY' and r.target_region is null) then
    perform private.raise_error('invalid', 'request_incomplete');
  end if;
  if r.custom_category is null and r.category_id = (select c.id from public.business_categories c where c.slug = 'other') then
    perform private.raise_error('invalid', 'category_other_required');
  end if;
  if r.quantity is not null and r.unit is null then perform private.raise_error('invalid', 'invalid_unit'); end if;
  if r.needed_by is not null and r.needed_by < current_date then perform private.raise_error('invalid', 'invalid_date'); end if;
  select * into p from public.buyer_request_private where request_id = p_request;
  if p.request_id is null or (p.contact_phone is null and p.contact_email is null) then perform private.raise_error('invalid', 'contact_required'); end if;
  if (select count(*) from public.buyer_requests x where x.buyer_org_id = r.buyer_org_id and x.status = 'open') >= 5 then
    perform private.raise_error('conflict', 'request_limit_reached');
  end if;
  if exists (select 1 from public.buyer_requests x
             where x.buyer_org_id = r.buyer_org_id and x.id <> r.id and x.status = 'open' and x.category_id = r.category_id
               and x.target_country = r.target_country and coalesce(x.target_state, x.target_region) = coalesce(r.target_state, r.target_region)
               and lower(x.title) = lower(r.title) and x.submitted_at > now() - interval '7 days') then
    perform private.raise_error('conflict', 'duplicate_request');
  end if;

  update public.buyer_requests set status = 'open', submitted_at = now(), expires_at = now() + interval '30 days',
    version = r.version + 1, updated_at = now() where id = p_request;
  v_n := private.compute_candidates(p_request, false);
  perform private.write_audit('request.submitted', r.buyer_org_id, 'buyer_request', p_request::text, '{}'::jsonb);
  return jsonb_build_object('id', p_request, 'status', 'open', 'candidates', v_n);
end;
$$;

-- Matching. Malaysian requests behave as before; a request for another country matches businesses based in that country.
create or replace function private.compute_candidates(p_request uuid, p_broaden boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.buyer_requests;
  v_n integer;
begin
  select * into r from public.buyer_requests where id = p_request;
  delete from public.request_seller_matches where request_id = p_request and status = 'candidate';

  with svc as (
    select s.org_id, (r.target_country = 'MY' and s.nationwide and l.live_country = 'MY') as nationwide,
           case when r.target_country = 'MY' then r.target_state = any (s.areas) else l.live_country = r.target_country end as in_area,
           s.min_order_qty, s.min_order_unit,
           s.lead_time_days, l.published_at
    from public.business_services s
    join public.business_listings l on l.org_id = s.org_id and l.live_status = 'published' and l.accepting_requests
    join public.organisations o on o.id = s.org_id and o.status = 'active' and o.type = 'business'
    where s.category_id = r.category_id
      and s.org_id <> r.buyer_org_id
      and case when r.target_country = 'MY'
               then (s.nationwide and l.live_country = 'MY') or r.target_state = any (s.areas) or (p_broaden and l.live_country = 'MY')
               else l.live_country = r.target_country or p_broaden end
      -- a stated minimum order in the same unit that the request is below is a known mismatch: do not invite
      and not (s.min_order_qty is not null and r.quantity is not null and r.unit is not null
               and lower(s.min_order_unit) = lower(r.unit) and r.quantity < s.min_order_qty)
  ), best as (
    select distinct on (org_id) * from svc order by org_id, (nationwide or in_area) desc, published_at
  )
  insert into public.request_seller_matches (request_id, seller_org_id, reason_codes, caution_codes)
  select p_request, b.org_id,
    array_remove(array[
      'category_match',
      case when b.nationwide then 'serves_nationwide' when b.in_area then case when r.target_country = 'MY' then 'serves_state' else 'based_in_country' end end,
      case when r.quantity is not null and b.min_order_qty is not null and lower(b.min_order_unit) = lower(coalesce(r.unit, '')) then 'min_order_ok' end,
      case when r.needed_by is not null and b.lead_time_days is not null and r.needed_by >= current_date + b.lead_time_days then 'lead_time_ok' end
    ], null),
    array_remove(array[
      case when not (b.nationwide or b.in_area) then 'outside_requested_area' end,
      case when r.needed_by is not null and b.lead_time_days is not null and r.needed_by < current_date + b.lead_time_days then 'lead_time_tight' end,
      case when r.quantity is not null and b.min_order_qty is not null and lower(b.min_order_unit) <> lower(coalesce(r.unit, '')) then 'min_order_unit_differs' end
    ], null)
  from best b
  order by (b.nationwide or b.in_area) desc, b.published_at
  limit 20
  on conflict (request_id, seller_org_id) do nothing;

  select count(*) into v_n from public.request_seller_matches where request_id = p_request and status = 'candidate';
  return v_n;
end;
$$;

create or replace function private.board_eligible(p_request uuid, p_seller uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.buyer_requests r
    join public.organisations bo on bo.id = r.buyer_org_id and bo.status = 'active'
    join public.organisations so on so.id = p_seller and so.status = 'active' and so.type = 'business'
    join public.business_listings l on l.org_id = p_seller and l.live_status = 'published' and l.accepting_requests
    join public.business_services s on s.org_id = p_seller and s.category_id = r.category_id
    where r.id = p_request and r.status = 'open' and r.visibility = 'eligible_sellers' and r.expires_at > now()
      and r.buyer_org_id <> p_seller
      and case when r.target_country = 'MY' then (s.nationwide and l.live_country = 'MY') or r.target_state = any (s.areas)
               else l.live_country = r.target_country end
      and not (s.min_order_qty is not null and r.quantity is not null and r.unit is not null
               and lower(s.min_order_unit) = lower(r.unit) and r.quantity < s.min_order_qty)
  );
$$;

create or replace function public.list_buyer_requests(p_org uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not private.is_member(p_org) then perform private.raise_error('not_found'); end if;
  perform private.sweep_requests();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'status', r.status, 'target_state', r.target_state, 'target_country', r.target_country, 'target_region', r.target_region,
      'custom_category', r.custom_category, 'currency', r.currency, 'budget_min', r.budget_min, 'budget_max', r.budget_max,
      'category_slug', c.slug, 'created_at', r.created_at, 'expires_at', r.expires_at,
      'invited', (select count(*) from public.request_seller_matches m where m.request_id = r.id and m.status in ('invited', 'interested', 'question', 'declined', 'expired', 'withdrawn') and m.invited_at is not null),
      'interested', (select count(*) from public.request_seller_matches m where m.request_id = r.id and m.status in ('interested', 'question')),
      'declined', (select count(*) from public.request_seller_matches m where m.request_id = r.id and m.status = 'declined'))
      order by r.created_at desc)
    from public.buyer_requests r left join public.business_categories c on c.id = r.category_id
    where r.buyer_org_id = p_org), '[]'::jsonb);
end;
$$;

create or replace function public.list_seller_requests(p_seller_org uuid, p_filter text default 'all')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_permission(p_seller_org, 'request:respond') then perform private.raise_error('forbidden'); end if;
  if p_filter not in ('all', 'new', 'replied', 'closed') then perform private.raise_error('invalid', 'invalid_status'); end if;
  perform private.sweep_requests();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'request_id', r.id, 'title', case when r.status in ('withdrawn', 'removed') or bo.status <> 'active' then null else r.title end,
      'category_slug', case when r.status in ('withdrawn', 'removed') or bo.status <> 'active' then null else c.slug end,
      'target_state', case when r.status in ('withdrawn', 'removed') or bo.status <> 'active' then null else r.target_state end,
      'target_country', case when r.status in ('withdrawn', 'removed') or bo.status <> 'active' then null else r.target_country end,
      'target_region', case when r.status in ('withdrawn', 'removed') or bo.status <> 'active' then null else r.target_region end,
      'custom_category', case when r.status in ('withdrawn', 'removed') or bo.status <> 'active' then null else r.custom_category end,
      'quantity', case when r.status in ('withdrawn', 'removed') or bo.status <> 'active' then null else r.quantity end,
      'unit', case when r.status in ('withdrawn', 'removed') or bo.status <> 'active' then null else r.unit end,
      'needed_by', case when r.status in ('withdrawn', 'removed') or bo.status <> 'active' then null else r.needed_by end, 'match_status', m.status, 'request_status', r.status,
      'invited_at', m.invited_at, 'responded_at', m.responded_at, 'enquiry_id', m.enquiry_id, 'expires_at', r.expires_at)
      order by coalesce(m.responded_at, m.invited_at) desc)
    from public.request_seller_matches m
    join public.buyer_requests r on r.id = m.request_id
    left join public.business_categories c on c.id = r.category_id
    join public.organisations bo on bo.id = r.buyer_org_id
    where m.seller_org_id = p_seller_org and m.status <> 'candidate' and m.invited_at is not null and r.status <> 'draft'
      and (p_filter = 'all'
        or (p_filter = 'new' and m.status = 'invited' and r.status = 'open')
        or (p_filter = 'replied' and m.status in ('interested', 'question', 'declined'))
        or (p_filter = 'closed' and (r.status <> 'open' or m.status in ('expired', 'withdrawn')))
    )), '[]'::jsonb);
end;
$$;

create or replace function public.get_request_for_seller(p_request uuid, p_seller_org uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.buyer_requests;
  m public.request_seller_matches;
  p public.buyer_request_private;
  v_responded boolean;
  v_board boolean := false;
  v jsonb;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_permission(p_seller_org, 'request:respond') then perform private.raise_error('forbidden'); end if;
  perform private.sweep_requests();
  select * into m from public.request_seller_matches where request_id = p_request and seller_org_id = p_seller_org;
  if m.id is null or m.status = 'candidate' or m.invited_at is null then
    -- Not invited: allowed only for an eligible seller looking at an open board request. Anything else is "not found".
    if not private.board_eligible(p_request, p_seller_org) then perform private.raise_error('not_found'); end if;
    v_board := true;
  end if;
  select * into r from public.buyer_requests where id = p_request;
  if v_board then
    v := jsonb_build_object('request_id', r.id, 'request_status', r.status, 'match_status', 'invited', 'invited_at', null,
      'responded_at', null, 'response_note', null, 'enquiry_id', null, 'expires_at', r.expires_at, 'from_board', true);
  else
    v := jsonb_build_object('request_id', r.id, 'request_status', r.status, 'match_status', m.status, 'invited_at', m.invited_at,
      'responded_at', m.responded_at, 'response_note', m.response_note, 'enquiry_id', m.enquiry_id, 'expires_at', r.expires_at,
      'from_board', r.visibility = 'eligible_sellers');
  end if;
  if r.status in ('withdrawn', 'removed') or (select o.status from public.organisations o where o.id = r.buyer_org_id) <> 'active' then return v; end if;
  if not v_board and m.status = 'invited' and m.viewed_at is null then
    update public.request_seller_matches set viewed_at = now(), updated_at = now() where id = m.id;
  end if;
  v_responded := not v_board and m.status in ('interested', 'question');
  v := v || jsonb_build_object('title', r.title, 'description', r.description, 'category_slug',
      (select c.slug from public.business_categories c where c.id = r.category_id),
      'target_state', r.target_state, 'target_country', r.target_country, 'target_region', r.target_region,
      'sourcing_requirements', r.sourcing_requirements, 'custom_category', r.custom_category, 'target_district', r.target_district, 'quantity', r.quantity, 'unit', r.unit,
      'needed_by', r.needed_by, 'budget_min', r.budget_min, 'budget_max', r.budget_max, 'currency', r.currency,
      'caution_codes', case when v_board then '[]'::jsonb else to_jsonb(m.caution_codes) end,
      'reason_codes', case when v_board then '[]'::jsonb else to_jsonb(m.reason_codes) end);
  if v_responded and r.share_contact and r.status = 'open' then
    select * into p from public.buyer_request_private where request_id = p_request;
    v := v || jsonb_build_object('buyer_name', (select o.name from public.organisations o where o.id = r.buyer_org_id),
      'contact_phone', p.contact_phone, 'contact_email', p.contact_email);
  end if;
  return v;
end;
$$;

-- The board gains country, currency and amount filters (new signature, so the old function is replaced).
drop function public.list_board_requests(uuid, text, text, integer);
create function public.list_board_requests(p_seller_org uuid, p_category text default null, p_state text default null, p_offset integer default 0,
  p_country text default null, p_currency text default null, p_amount_min numeric default null, p_amount_max numeric default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cat uuid;
  v_off integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer;
  v_items jsonb;
  v_country text := upper(nullif(p_country, ''));
  v_currency text := upper(nullif(p_currency, ''));
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_permission(p_seller_org, 'request:respond') then perform private.raise_error('forbidden'); end if;
  if nullif(p_category, '') is not null then
    select c.id into v_cat from public.business_categories c where c.slug = p_category and c.active;
    if v_cat is null then perform private.raise_error('invalid', 'invalid_category'); end if;
  end if;
  if v_country is not null and not private.valid_country(v_country) then perform private.raise_error('invalid', 'invalid_country'); end if;
  if nullif(p_state, '') is not null and not (private.valid_state(p_state) and coalesce(v_country, 'MY') = 'MY')
     and not (v_country is not null and v_country <> 'MY' and private.valid_region(v_country, p_state)) then
    perform private.raise_error('invalid', 'invalid_state');
  end if;
  if v_currency is not null and not private.valid_request_currency(v_currency) then perform private.raise_error('invalid', 'invalid_currency'); end if;
  -- Amounts are compared only inside one currency: there is no conversion.
  if (p_amount_min is not null or p_amount_max is not null) and v_currency is null then perform private.raise_error('invalid', 'currency_required'); end if;
  if p_amount_min < 0 or p_amount_max < 0 or p_amount_max < p_amount_min then perform private.raise_error('invalid', 'invalid_budget'); end if;
  perform private.sweep_requests();

  with elig as (
    select r.*, c.slug as cat_slug
    from public.buyer_requests r
    join public.business_categories c on c.id = r.category_id
    where r.status = 'open' and r.visibility = 'eligible_sellers'
      and (v_cat is null or r.category_id = v_cat)
      and (v_country is null or r.target_country = v_country)
      and (nullif(p_state, '') is null or r.target_state = p_state or r.target_region = p_state)
      and (v_currency is null or r.currency = v_currency)
      and (p_amount_min is null or coalesce(r.budget_max, r.budget_min) >= p_amount_min)
      and (p_amount_max is null or coalesce(r.budget_min, r.budget_max) <= p_amount_max)
      and private.board_eligible(r.id, p_seller_org)
  )
  select (select count(*) from elig),
         coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc) from (
           select e.id as request_id, e.title, e.cat_slug as category_slug, e.custom_category, e.target_country, e.target_region, e.currency,
                  e.target_state, e.target_district, e.quantity, e.unit,
                  e.needed_by, e.budget_min, e.budget_max, e.created_at, e.expires_at,
                  (select m.status from public.request_seller_matches m where m.request_id = e.id and m.seller_org_id = p_seller_org
                     and m.invited_at is not null) as my_status
           from elig e order by e.created_at desc limit 20 offset v_off) x), '[]'::jsonb)
  into v_total, v_items;
  return jsonb_build_object('total', v_total, 'items', v_items);
end;
$$;

revoke all on function public.list_board_requests(uuid, text, text, integer, text, text, numeric, numeric) from public, anon, authenticated, service_role;
grant execute on function public.list_board_requests(uuid, text, text, integer, text, text, numeric, numeric) to authenticated;
