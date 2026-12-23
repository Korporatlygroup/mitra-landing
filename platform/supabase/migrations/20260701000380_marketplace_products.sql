-- Marketplace products and the business showroom (additive; builds on 20260701000210 / 250 biz_products and 310 listing media).
--
-- 1. biz_products gets the fields a buyer needs to judge an offering honestly: a "starting from" price state, availability, lead time,
--    a delivery note (products only), up to twelve structured specifications, a project date and an owner-chosen display order. A third kind,
--    'project' (recent work), lets the showroom show finished work with photos; it has no price, order quantity or delivery.
-- 2. biz_product_media: up to eight photos per product, an explicit cover, an order and alternative text. Only the trusted server writes a
--    photo, after validation, metadata stripping and a clean malware scan (service_register_biz_product_media). Adding a photo sends the item
--    back to draft (the same rule as editing its text: the public sees only what INOK reviewed). Removing a photo, choosing the cover and
--    reordering never need a new review, because they cannot introduce new content.
-- 3. biz_product_saves: a signed-in person's saved listings.
-- 4. Read functions for the public marketplace: market_search, market_product, market_product_media_object. Public reads only ever see
--    live items of published listings of active organisations.
--
-- Nothing existing is dropped or narrowed. Rollback: supabase/rollback/000380_down.sql (not a migration, never applied automatically).

------------------------------------------------------------------------------------------------
-- 1. Product fields
------------------------------------------------------------------------------------------------
alter table public.biz_products drop constraint biz_products_kind_check;
alter table public.biz_products add constraint biz_products_kind_check check (kind in ('product', 'service', 'project'));
alter table public.biz_products
  add column price_from boolean not null default false,
  add column availability text check (availability in ('available', 'made_to_order', 'limited')),
  add column lead_time_days integer check (lead_time_days between 0 and 365),
  add column delivery_note text check (char_length(delivery_note) between 1 and 200),
  add column specs jsonb not null default '[]'::jsonb check (jsonb_typeof(specs) = 'array' and jsonb_array_length(specs) <= 12),
  add column project_date date,
  add column sort integer not null default 0;
create index biz_products_market on public.biz_products (created_at desc) where status = 'live';

------------------------------------------------------------------------------------------------
-- 2. Photos
------------------------------------------------------------------------------------------------
create table public.biz_product_media (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  product_id uuid not null references public.biz_products (id) on delete cascade,
  storage_path text not null unique check (storage_path ~ '^listings/[0-9a-f-]{36}/[A-Za-z0-9._-]{8,120}$'),
  mime_type text not null check (mime_type in ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes bigint not null check (size_bytes between 1 and 5242880),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  alt_text text check (char_length(alt_text) between 1 and 160),
  sort integer not null default 0,
  is_cover boolean not null default false,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create index biz_product_media_product on public.biz_product_media (product_id, sort);
create unique index biz_product_media_one_cover on public.biz_product_media (product_id) where is_cover;
alter table public.biz_product_media enable row level security;
create policy biz_product_media_select on public.biz_product_media for select to authenticated
  using (private.has_permission(org_id, 'business:edit') or private.has_platform_permission('listing:review'));
grant select on public.biz_product_media to authenticated;

create table public.biz_product_saves (
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id uuid not null references public.biz_products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
alter table public.biz_product_saves enable row level security;
create policy biz_product_saves_select on public.biz_product_saves for select to authenticated using (user_id = (select auth.uid()));
grant select on public.biz_product_saves to authenticated;

------------------------------------------------------------------------------------------------
-- Save: the same rules as before plus the new fields. A key that is not sent keeps the stored value, so an older caller cannot wipe a field.
------------------------------------------------------------------------------------------------
create function private.clean_specs(p_specs jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare
  v_out jsonb := '[]'::jsonb;
  v_item jsonb;
  v_label text;
  v_value text;
begin
  if p_specs is null or jsonb_typeof(p_specs) = 'null' then return '[]'::jsonb; end if;
  if jsonb_typeof(p_specs) <> 'array' then perform private.raise_error('invalid', 'invalid_spec'); end if;
  for v_item in select * from jsonb_array_elements(p_specs) loop
    if jsonb_typeof(v_item) <> 'object' then perform private.raise_error('invalid', 'invalid_spec'); end if;
    v_label := btrim(regexp_replace(coalesce(v_item ->> 'label', ''), '[[:cntrl:]]', ' ', 'g'));
    v_value := btrim(regexp_replace(coalesce(v_item ->> 'value', ''), '[[:cntrl:]]', ' ', 'g'));
    -- A completely empty row is simply dropped; a half-filled row is an error the person can fix.
    if v_label = '' and v_value = '' then continue; end if;
    if char_length(v_label) not between 1 and 40 or char_length(v_value) not between 1 and 120 then
      perform private.raise_error('invalid', 'invalid_spec');
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('label', v_label, 'value', v_value));
  end loop;
  if jsonb_array_length(v_out) > 12 then perform private.raise_error('invalid', 'invalid_spec'); end if;
  return v_out;
end;
$$;

create or replace function public.biz_product_save(p_org uuid, p_id uuid, p_data jsonb, p_expected_version integer) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  r public.biz_products;
  v_kind text; v_name text; v_desc text; v_price integer; v_unit text; v_min integer; v_ask boolean;
  v_cat uuid; v_slug text; v_food boolean; v_other text; v_halal text;
  v_from boolean; v_avail text; v_lead integer; v_delivery text; v_specs jsonb; v_date date; v_date_text text;
begin
  perform private.assert_biz_org(p_org);
  if p_data is null or jsonb_typeof(p_data) <> 'object' then perform private.raise_error('invalid', 'invalid_data'); end if;
  v_kind := coalesce(nullif(p_data ->> 'kind', ''), 'product');
  v_name := btrim(coalesce(p_data ->> 'name', ''));
  v_desc := nullif(btrim(coalesce(p_data ->> 'description', '')), '');
  v_ask := coalesce((p_data ->> 'ask_for_quote') = 'true', false);
  begin
    v_price := nullif(btrim(coalesce(p_data ->> 'price_cents', '')), '')::integer;
    v_min := nullif(btrim(coalesce(p_data ->> 'min_order', '')), '')::integer;
  exception when invalid_text_representation or numeric_value_out_of_range then
    perform private.raise_error('invalid', 'invalid_data');
  end;
  v_unit := nullif(btrim(coalesce(p_data ->> 'unit', '')), '');
  if v_kind not in ('product', 'service', 'project') or char_length(v_name) < 2 or char_length(v_name) > 120
     or char_length(coalesce(v_desc, '')) > 1000 or v_price < 0 or v_price > 100000000 or v_min < 1 or v_min > 1000000
     or (v_unit is not null and v_unit not in ('piece', 'set', 'kg', 'hour', 'day', 'job')) then
    perform private.raise_error('invalid', 'invalid_data');
  end if;
  if v_ask then v_price := null; end if;

  if p_id is not null then
    select * into r from public.biz_products where id = p_id and org_id = p_org for update;
    if r.id is null or r.status = 'archived' then perform private.raise_error('not_found'); end if;
    if r.version <> p_expected_version then perform private.raise_error('conflict', 'stale_version'); end if;
  end if;

  if p_data ? 'category_slug' then
    v_slug := nullif(btrim(coalesce(p_data ->> 'category_slug', '')), '');
    if v_slug is not null then
      select c.id into v_cat from public.business_categories c where c.slug = v_slug and c.active;
      if v_cat is null then perform private.raise_error('invalid', 'invalid_category'); end if;
    end if;
  else
    v_cat := r.category_id;
  end if;
  v_slug := null;
  select c.slug, c.halal_applicable into v_slug, v_food from public.business_categories c where c.id = v_cat;
  v_other := case when p_data ? 'category_other' then private.clean_other(p_data ->> 'category_other') else r.category_other end;
  if v_slug is distinct from 'other' then
    v_other := null;
  elsif v_other is null then
    perform private.raise_error('invalid', 'category_other_required');
  end if;
  v_halal := case when p_data ? 'halal_status' then coalesce(nullif(btrim(p_data ->> 'halal_status'), ''), 'not_specified')
                  else coalesce(r.halal_status, 'not_specified') end;
  if v_halal not in ('halal', 'non_halal', 'not_specified') then perform private.raise_error('invalid', 'invalid_halal'); end if;
  if not coalesce(v_food, false) then v_halal := 'not_specified'; end if;

  -- New commercial fields.
  v_from := case when p_data ? 'price_from' then coalesce((p_data ->> 'price_from') = 'true', false) else coalesce(r.price_from, false) end;
  v_avail := case when p_data ? 'availability' then nullif(btrim(coalesce(p_data ->> 'availability', '')), '') else r.availability end;
  if v_avail is not null and v_avail not in ('available', 'made_to_order', 'limited') then perform private.raise_error('invalid', 'invalid_availability'); end if;
  begin
    v_lead := case when p_data ? 'lead_time_days' then nullif(btrim(coalesce(p_data ->> 'lead_time_days', '')), '')::integer else r.lead_time_days end;
  exception when invalid_text_representation or numeric_value_out_of_range then
    perform private.raise_error('invalid', 'invalid_lead_time');
  end;
  if v_lead is not null and (v_lead < 0 or v_lead > 365) then perform private.raise_error('invalid', 'invalid_lead_time'); end if;
  v_delivery := case when p_data ? 'delivery_note'
                     then nullif(btrim(regexp_replace(coalesce(p_data ->> 'delivery_note', ''), '[[:cntrl:]]', ' ', 'g')), '')
                     else r.delivery_note end;
  if char_length(coalesce(v_delivery, '')) > 200 then perform private.raise_error('invalid', 'invalid_data'); end if;
  v_specs := case when p_data ? 'specs' then private.clean_specs(p_data -> 'specs') else coalesce(r.specs, '[]'::jsonb) end;
  if p_data ? 'project_date' then
    v_date_text := nullif(btrim(coalesce(p_data ->> 'project_date', '')), '');
    if v_date_text is not null then
      if v_date_text !~ '^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$' then perform private.raise_error('invalid', 'invalid_date'); end if;
      if length(v_date_text) = 7 then v_date_text := v_date_text || '-01'; end if;
      begin
        v_date := v_date_text::date;
      exception when invalid_datetime_format or datetime_field_overflow then
        perform private.raise_error('invalid', 'invalid_date');
      end;
      if v_date > current_date then perform private.raise_error('invalid', 'invalid_date'); end if;
    end if;
  else
    v_date := r.project_date;
  end if;

  -- What does not apply to the kind is cleared, so a service never carries an order quantity or delivery and finished work has no price.
  if v_kind = 'service' then v_min := null; v_delivery := null; end if;
  if v_kind = 'project' then
    v_price := null; v_unit := null; v_min := null; v_ask := false; v_from := false; v_avail := null; v_lead := null; v_delivery := null;
  else
    v_date := null;
  end if;
  if v_price is null then v_from := false; end if;

  if p_id is null then
    if (select count(*) from public.biz_products where org_id = p_org and status <> 'archived') >= 200 then
      perform private.raise_error('conflict', 'limit_reached');
    end if;
    insert into public.biz_products (org_id, kind, name, description, price_cents, unit, min_order, ask_for_quote,
      category_id, category_other, halal_status, price_from, availability, lead_time_days, delivery_note, specs, project_date, created_by)
    values (p_org, v_kind, v_name, v_desc, v_price, v_unit, v_min, v_ask, v_cat, v_other, v_halal,
      v_from, v_avail, v_lead, v_delivery, v_specs, v_date, auth.uid()) returning * into r;
    perform private.write_audit('biz.product.created', p_org, 'biz_product', r.id::text, jsonb_build_object('kind', v_kind));
  else
    -- A change always goes back to draft: what the public sees is only ever what INOK reviewed.
    update public.biz_products set kind = v_kind, name = v_name, description = v_desc, price_cents = v_price, unit = v_unit,
      min_order = v_min, ask_for_quote = v_ask, category_id = v_cat, category_other = v_other, halal_status = v_halal,
      price_from = v_from, availability = v_avail, lead_time_days = v_lead, delivery_note = v_delivery, specs = v_specs, project_date = v_date,
      status = 'draft', review_note = null, version = version + 1, updated_at = now()
    where id = p_id returning * into r;
    perform private.write_audit('biz.product.updated', p_org, 'biz_product', r.id::text, jsonb_build_object('kind', v_kind));
  end if;
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status);
end;
$$;

-- Same as before, except finished work has no price to ask for.
create or replace function public.biz_product_submit(p_org uuid, p_id uuid, p_expected_version integer) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare r public.biz_products;
begin
  perform private.assert_biz_org(p_org);
  select * into r from public.biz_products where id = p_id and org_id = p_org for update;
  if r.id is null or r.status = 'archived' then perform private.raise_error('not_found'); end if;
  if r.version <> p_expected_version then perform private.raise_error('conflict', 'stale_version'); end if;
  if r.status not in ('draft', 'changes_requested') then perform private.raise_error('conflict', 'state'); end if;
  if r.kind <> 'project' and not r.ask_for_quote and r.price_cents is null then perform private.raise_error('invalid', 'price_required'); end if;
  update public.biz_products set status = 'in_review', submitted_at = now(), review_note = null, version = version + 1, updated_at = now()
    where id = p_id returning * into r;
  perform private.write_audit('biz.product.submitted', p_org, 'biz_product', r.id::text, '{}'::jsonb);
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status);
end;
$$;

------------------------------------------------------------------------------------------------
-- Photos: register (trusted server only), remove, arrange; display order of the items themselves
------------------------------------------------------------------------------------------------
create function public.service_register_biz_product_media(p_org uuid, p_user uuid, p_product uuid, p_mime text, p_size bigint, p_sha256 text,
  p_storage_path text, p_alt text) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  r public.biz_products;
  v_id uuid;
  v_count integer;
  v_alt text := nullif(btrim(regexp_replace(coalesce(p_alt, ''), '[[:cntrl:]]', ' ', 'g')), '');
begin
  if not exists (
    select 1 from public.memberships m
    join public.organisations o on o.id = m.org_id and o.status = 'active' and o.type = 'business'
    join public.role_permissions rp on rp.role = m.role and rp.permission = 'business:edit'
    where m.org_id = p_org and m.user_id = p_user and m.status = 'active'
  ) then
    perform private.raise_error('forbidden');
  end if;
  if p_storage_path is null or p_storage_path !~ ('^listings/' || p_org::text || '/[A-Za-z0-9._-]{8,120}$') then
    perform private.raise_error('invalid', 'invalid_path');
  end if;
  if char_length(coalesce(v_alt, '')) > 160 then perform private.raise_error('invalid', 'invalid_data'); end if;
  select * into r from public.biz_products where id = p_product and org_id = p_org for update;
  if r.id is null or r.status = 'archived' then perform private.raise_error('not_found'); end if;
  select count(*) into v_count from public.biz_product_media where product_id = p_product;
  if v_count >= 8 then perform private.raise_error('conflict', 'media_limit_reached'); end if;
  insert into public.biz_product_media (org_id, product_id, storage_path, mime_type, size_bytes, sha256, alt_text, sort, is_cover, created_by)
  values (p_org, p_product, p_storage_path, p_mime, p_size, p_sha256, v_alt, v_count + 1, v_count = 0, p_user)
  returning id into v_id;
  -- A new photo is new content: the item goes back to draft until INOK has reviewed it.
  update public.biz_products set status = 'draft', review_note = null, version = version + 1, updated_at = now() where id = p_product returning * into r;
  perform private.write_audit('biz.product.media_added', p_org, 'biz_product', p_product::text, '{}'::jsonb);
  return jsonb_build_object('id', v_id, 'version', r.version, 'status', r.status);
end;
$$;

create function public.biz_product_media_remove(p_org uuid, p_product uuid, p_media uuid) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  r public.biz_products;
  m public.biz_product_media;
begin
  perform private.assert_biz_org(p_org);
  select * into r from public.biz_products where id = p_product and org_id = p_org for update;
  if r.id is null or r.status = 'archived' then perform private.raise_error('not_found'); end if;
  delete from public.biz_product_media where id = p_media and product_id = p_product and org_id = p_org returning * into m;
  if m.id is null then perform private.raise_error('not_found'); end if;
  -- The cover moves to the first remaining photo.
  if m.is_cover then
    update public.biz_product_media set is_cover = true
    where id = (select x.id from public.biz_product_media x where x.product_id = p_product order by x.sort, x.created_at limit 1);
  end if;
  update public.biz_products set version = version + 1, updated_at = now() where id = p_product returning * into r;
  perform private.write_audit('biz.product.media_removed', p_org, 'biz_product', p_product::text, '{}'::jsonb);
  return jsonb_build_object('replaced_path', m.storage_path, 'version', r.version, 'status', r.status);
end;
$$;

-- p_items: every photo of the product, in the wanted order: [{"id": "...", "alt": "...", "cover": true}]. Exactly one is the cover
-- (the first marked, otherwise the one that was). Changing only the order or the cover needs no new review; a changed description does.
create function public.biz_product_media_arrange(p_org uuid, p_product uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  r public.biz_products;
  v_item jsonb;
  v_ids uuid[] := '{}';
  v_id uuid;
  v_alt text;
  v_cover uuid;
  v_old_cover uuid;
  v_n integer := 0;
  v_alt_changed boolean := false;
  m public.biz_product_media;
begin
  perform private.assert_biz_org(p_org);
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 8 then perform private.raise_error('invalid', 'invalid_data'); end if;
  select * into r from public.biz_products where id = p_product and org_id = p_org for update;
  if r.id is null or r.status = 'archived' then perform private.raise_error('not_found'); end if;
  select id into v_old_cover from public.biz_product_media where product_id = p_product and is_cover;
  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_id := (v_item ->> 'id')::uuid;
    exception when invalid_text_representation then
      perform private.raise_error('invalid', 'invalid_data');
    end;
    if v_id = any (v_ids) then perform private.raise_error('invalid', 'invalid_data'); end if;
    select * into m from public.biz_product_media where id = v_id and product_id = p_product;
    if m.id is null then perform private.raise_error('invalid', 'invalid_data'); end if;
    v_ids := v_ids || v_id;
  end loop;
  if cardinality(v_ids) <> (select count(*) from public.biz_product_media where product_id = p_product) then
    perform private.raise_error('invalid', 'invalid_data');
  end if;
  if cardinality(v_ids) = 0 then return jsonb_build_object('version', r.version, 'status', r.status); end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    if v_cover is null and coalesce((v_item ->> 'cover') = 'true', false) then v_cover := (v_item ->> 'id')::uuid; end if;
  end loop;
  if v_cover is null then v_cover := coalesce(v_old_cover, v_ids[1]); end if;
  update public.biz_product_media set is_cover = false where product_id = p_product and is_cover;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_n := v_n + 1;
    v_id := (v_item ->> 'id')::uuid;
    v_alt := nullif(btrim(regexp_replace(coalesce(v_item ->> 'alt', ''), '[[:cntrl:]]', ' ', 'g')), '');
    if char_length(coalesce(v_alt, '')) > 160 then perform private.raise_error('invalid', 'invalid_data'); end if;
    if v_alt is distinct from (select alt_text from public.biz_product_media where id = v_id) then v_alt_changed := true; end if;
    update public.biz_product_media set sort = v_n, alt_text = v_alt, is_cover = (id = v_cover) where id = v_id;
  end loop;
  if v_alt_changed then
    update public.biz_products set status = 'draft', review_note = null, version = version + 1, updated_at = now() where id = p_product returning * into r;
  else
    update public.biz_products set version = version + 1, updated_at = now() where id = p_product returning * into r;
  end if;
  perform private.write_audit('biz.product.media_arranged', p_org, 'biz_product', p_product::text, '{}'::jsonb);
  return jsonb_build_object('version', r.version, 'status', r.status);
end;
$$;

-- The owner's display order of products, services and recent work (no review: it only changes the order).
create function public.biz_products_reorder(p_org uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  perform private.assert_biz_org(p_org);
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 200
     or cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) x)
     or (select count(*) from public.biz_products where org_id = p_org and id = any (p_ids)) <> cardinality(p_ids) then
    perform private.raise_error('invalid', 'invalid_data');
  end if;
  update public.biz_products p set sort = o.n
  from (select x.id, x.n::integer from unnest(p_ids) with ordinality as x(id, n)) o
  where p.id = o.id and p.org_id = p_org and p.sort is distinct from o.n::integer;
  perform private.write_audit('biz.product.reordered', p_org, 'biz_product', p_org::text, jsonb_build_object('count', cardinality(p_ids)));
end;
$$;

------------------------------------------------------------------------------------------------
-- Public reads
------------------------------------------------------------------------------------------------
-- The one place that decides what the public may see: a live item of a published listing of an active organisation.
create function private.market_visible(p_product uuid) returns boolean
language sql stable security definer set search_path = '' as
$$
  select exists (
    select 1 from public.biz_products p
    join public.business_listings l on l.org_id = p.org_id and l.live_status = 'published'
    join public.organisations o on o.id = p.org_id and o.status = 'active'
    where p.id = p_product and p.status = 'live'
  );
$$;

-- One item as a card: the same shape for search, saved listings and related offerings.
create function private.market_card(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object(
    'id', p.id, 'kind', p.kind, 'name', p.name, 'summary', left(coalesce(p.description, ''), 160),
    'price_cents', p.price_cents, 'price_from', p.price_from, 'ask_for_quote', p.ask_for_quote or p.price_cents is null, 'unit', p.unit,
    'min_order', p.min_order, 'availability', p.availability, 'lead_time_days', p.lead_time_days,
    'halal_status', nullif(p.halal_status, 'not_specified'),
    'category', private.category_json(p.category_id), 'category_other', p.category_other,
    'cover', (select m.id from public.biz_product_media m where m.product_id = p.id order by m.is_cover desc, m.sort, m.created_at limit 1),
    'cover_alt', (select m.alt_text from public.biz_product_media m where m.product_id = p.id order by m.is_cover desc, m.sort, m.created_at limit 1),
    'media_count', (select count(*) from public.biz_product_media m where m.product_id = p.id),
    'supplier', jsonb_build_object(
      'slug', l.slug, 'name', l.live_name, 'state', l.live_state, 'district', l.live_district, 'country', l.live_country,
      'verified', exists (select 1 from public.verification_claims vc where vc.org_id = p.org_id and vc.status = 'approved'),
      'logo', (select m.id from public.business_listing_media m where m.org_id = p.org_id and m.kind = 'logo' and m.state = 'live' and m.storage_path is not null)))
  from public.biz_products p
  join public.business_listings l on l.org_id = p.org_id
  where p.id = p_product;
$$;

create function public.market_search(p_q text default null, p_categories text[] default null, p_state text default null,
  p_kind text default null, p_price text default null, p_availability text default null, p_sort text default null,
  p_limit integer default 12, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare
  v_q text := nullif(btrim(coalesce(p_q, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 12), 1), 24);
  v_off integer := least(greatest(coalesce(p_offset, 0), 0), 1000);
  v_pat text;
  v_total integer;
  v_items jsonb;
begin
  if char_length(coalesce(v_q, '')) > 80 then perform private.raise_error('invalid', 'invalid_query'); end if;
  if p_categories is not null and (cardinality(p_categories) > 20
     or exists (select 1 from unnest(p_categories) x where x is null or x !~ '^[a-z0-9-]{2,40}$')) then
    perform private.raise_error('invalid', 'invalid_category');
  end if;
  if p_state is not null and not private.valid_state(p_state) then perform private.raise_error('invalid', 'invalid_state'); end if;
  if p_kind is not null and p_kind not in ('product', 'service') then perform private.raise_error('invalid', 'invalid_data'); end if;
  if p_price is not null and p_price not in ('fixed', 'from', 'quote') then perform private.raise_error('invalid', 'invalid_data'); end if;
  if p_availability is not null and p_availability not in ('available', 'made_to_order', 'limited') then perform private.raise_error('invalid', 'invalid_data'); end if;
  if p_sort is not null and p_sort not in ('new', 'price_asc', 'price_desc', 'name') then perform private.raise_error('invalid', 'invalid_data'); end if;
  v_pat := '%' || replace(replace(replace(coalesce(v_q, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';

  with base as (
    select p.id, p.created_at, p.name, p.price_cents, (p.price_cents is null or p.ask_for_quote) as rfq
    from public.biz_products p
    join public.business_listings l on l.org_id = p.org_id and l.live_status = 'published'
    join public.organisations o on o.id = p.org_id and o.status = 'active'
    left join public.business_categories c on c.id = p.category_id
    where p.status = 'live' and p.kind in ('product', 'service')
      and (p_kind is null or p.kind = p_kind)
      and (p_categories is null or c.slug = any (p_categories))
      and (p_state is null or l.live_state = p_state)
      and (p_availability is null or p.availability = p_availability)
      and (p_price is null
           or (p_price = 'quote' and (p.ask_for_quote or p.price_cents is null))
           or (p_price = 'fixed' and not p.ask_for_quote and p.price_cents is not null and not p.price_from)
           or (p_price = 'from' and not p.ask_for_quote and p.price_cents is not null and p.price_from))
      and (v_q is null or p.name ilike v_pat or p.description ilike v_pat or p.category_other ilike v_pat or l.live_name ilike v_pat
           or c.name_en ilike v_pat or c.name_ms ilike v_pat or c.name_ta ilike v_pat
           or l.live_state ilike v_pat or l.live_district ilike v_pat)
  )
  select (select count(*) from base),
         coalesce((select jsonb_agg(private.market_card(x.id) order by x.rn)
                   from (select b.id, row_number() over (
                           order by case when p_sort = 'name' then b.name end,
                                    case when p_sort = 'price_asc' then (case when b.rfq then 1 else 0 end) end,
                                    case when p_sort = 'price_asc' then b.price_cents end asc,
                                    case when p_sort = 'price_desc' then (case when b.rfq then 1 else 0 end) end,
                                    case when p_sort = 'price_desc' then b.price_cents end desc,
                                    b.created_at desc, b.id) rn from base b) x
                   where x.rn > v_off and x.rn <= v_off + v_limit), '[]'::jsonb)
  into v_total, v_items;

  return jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_off, 'items', v_items,
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('slug', g.slug, 'name_en', g.name_en, 'name_ms', g.name_ms, 'name_ta', g.name_ta,
                 'icon', g.icon) order by g.sort, g.slug), '[]'::jsonb) from public.business_category_groups g),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'name_en', c.name_en, 'name_ms', c.name_ms, 'name_ta', c.name_ta,
                     'group_slug', c.group_slug, 'icon', c.icon, 'halal_applicable', c.halal_applicable, 'n', coalesce(n.n, 0))
                     order by c.sort, c.slug), '[]'::jsonb)
                   from public.business_categories c
                   left join (select p.category_id, count(*)::integer n from public.biz_products p
                              join public.business_listings bl on bl.org_id = p.org_id and bl.live_status = 'published'
                              join public.organisations o on o.id = p.org_id and o.status = 'active'
                              where p.status = 'live' and p.kind in ('product', 'service') group by p.category_id) n on n.category_id = c.id
                   where c.active));
end;
$$;

-- One live item with everything its page shows. Returns null when the item is not public.
create function public.market_product(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare
  p public.biz_products;
  l public.business_listings;
begin
  if p_id is null or not private.market_visible(p_id) then return null; end if;
  select * into p from public.biz_products where id = p_id;
  if p.kind = 'project' then return null; end if;
  select * into l from public.business_listings where org_id = p.org_id;
  return private.market_card(p_id) || jsonb_build_object(
    'description', p.description, 'specs', p.specs, 'delivery_note', p.delivery_note, 'updated_at', p.updated_at,
    'media', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'alt', m.alt_text, 'cover', m.is_cover) order by m.is_cover desc, m.sort, m.created_at)
                       from public.biz_product_media m where m.product_id = p_id), '[]'::jsonb),
    'supplier_detail', jsonb_build_object('headline', l.live_headline, 'accepting_requests', l.accepting_requests,
      'serves_nationwide', exists (select 1 from public.business_services s where s.org_id = p.org_id and s.nationwide)),
    'related', coalesce((select jsonb_agg(private.market_card(x.id) order by x.rank, x.created_at desc)
      from (select r.id, r.created_at, case when r.org_id = p.org_id then 0 else 1 end as rank
            from public.biz_products r
            where r.id <> p_id and r.kind in ('product', 'service') and private.market_visible(r.id)
              and (r.org_id = p.org_id or (p.category_id is not null and r.category_id = p.category_id))
            order by case when r.org_id = p.org_id then 0 else 1 end, r.created_at desc limit 4) x), '[]'::jsonb));
end;
$$;

-- Where the bytes of a product photo are, only if the caller may see them: a public item's photo, or the owner's or a reviewer's own view.
create function public.market_product_media_object(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare
  m public.biz_product_media;
begin
  select * into m from public.biz_product_media x where x.id = p_id;
  if m.id is null then perform private.raise_error('not_found'); end if;
  if not private.market_visible(m.product_id)
     and not (auth.uid() is not null and (private.has_permission(m.org_id, 'business:edit') or private.has_platform_permission('listing:review'))) then
    perform private.raise_error('not_found');
  end if;
  return jsonb_build_object('storage_path', m.storage_path, 'mime_type', m.mime_type);
end;
$$;

-- The public profile: every live item, with its photos. Finished work ('project') is included; the page sorts items by kind.
create or replace function public.public_biz_products(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare v_org uuid;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9-]{3,80}$' then return '[]'::jsonb; end if;
  select l.org_id into v_org from public.business_listings l join public.organisations o on o.id = l.org_id and o.status = 'active'
    where l.slug = p_slug and l.live_status = 'published';
  if v_org is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'name', p.name, 'description', p.description,
      'price_cents', p.price_cents, 'unit', p.unit, 'min_order', p.min_order, 'ask_for_quote', p.ask_for_quote,
      'price_from', p.price_from, 'availability', p.availability, 'project_date', p.project_date,
      'category', private.category_json(p.category_id), 'category_other', p.category_other,
      'halal_status', nullif(p.halal_status, 'not_specified'),
      'media', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'alt', m.alt_text) order by m.is_cover desc, m.sort, m.created_at)
                         from public.biz_product_media m where m.product_id = p.id), '[]'::jsonb)) order by p.sort, p.created_at desc)
    from public.biz_products p where p.org_id = v_org and p.status = 'live'), '[]'::jsonb);
end;
$$;

-- The reviewer's queue also shows the new fields and the photos.
create or replace function public.admin_biz_products(p_status text) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_platform_permission('listing:review') then perform private.raise_error('not_found'); end if;
  if p_status is not null and p_status not in ('draft', 'in_review', 'live', 'changes_requested', 'rejected', 'archived') then
    perform private.raise_error('invalid', 'state');
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'org_id', x.org_id, 'org_name', x.org_name, 'kind', x.kind, 'name', x.name,
      'description', x.description, 'price_cents', x.price_cents, 'unit', x.unit, 'min_order', x.min_order, 'ask_for_quote', x.ask_for_quote,
      'price_from', x.price_from, 'availability', x.availability, 'lead_time_days', x.lead_time_days, 'delivery_note', x.delivery_note,
      'specs', x.specs, 'project_date', x.project_date,
      'media', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'alt', m.alt_text, 'cover', m.is_cover) order by m.is_cover desc, m.sort, m.created_at)
                         from public.biz_product_media m where m.product_id = x.id), '[]'::jsonb),
      'category', private.category_json(x.category_id), 'category_other', x.category_other, 'halal_status', x.halal_status,
      'status', x.status, 'review_note', x.review_note, 'submitted_at', x.submitted_at, 'version', x.version) order by x.submitted_at nulls last, x.created_at)
    from (select p.*, o.name org_name from public.biz_products p join public.organisations o on o.id = p.org_id
          where (p_status is null and p.status <> 'archived' and p.status <> 'draft' or p.status = p_status) order by p.submitted_at nulls last, p.created_at limit 200) x
  ), '[]'::jsonb);
end;
$$;

------------------------------------------------------------------------------------------------
-- Saved listings
------------------------------------------------------------------------------------------------
create function public.market_save(p_product uuid, p_saved boolean) returns boolean
language plpgsql security definer set search_path = '' as
$$
declare v_user uuid := auth.uid();
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if p_product is null or p_saved is null then perform private.raise_error('invalid', 'invalid_data'); end if;
  if p_saved then
    if not private.market_visible(p_product) then perform private.raise_error('not_found'); end if;
    if (select count(*) from public.biz_product_saves where user_id = v_user) >= 200
       and not exists (select 1 from public.biz_product_saves where user_id = v_user and product_id = p_product) then
      perform private.raise_error('conflict', 'limit_reached');
    end if;
    insert into public.biz_product_saves (user_id, product_id) values (v_user, p_product) on conflict do nothing;
  else
    delete from public.biz_product_saves where user_id = v_user and product_id = p_product;
  end if;
  return p_saved;
end;
$$;

-- The caller's saved listings that are still public, newest save first, and the ids of every save (for the heart on cards).
create function public.market_my_saves() returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare v_user uuid := auth.uid();
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  return jsonb_build_object(
    'ids', coalesce((select jsonb_agg(s.product_id) from public.biz_product_saves s where s.user_id = v_user), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(private.market_card(s.product_id) order by s.created_at desc)
                       from public.biz_product_saves s where s.user_id = v_user and private.market_visible(s.product_id)), '[]'::jsonb));
end;
$$;

------------------------------------------------------------------------------------------------
-- Grants (default deny; everything is explicit)
------------------------------------------------------------------------------------------------
revoke all on function
  private.clean_specs(jsonb), private.market_visible(uuid), private.market_card(uuid),
  public.biz_product_save(uuid, uuid, jsonb, integer), public.biz_product_submit(uuid, uuid, integer),
  public.service_register_biz_product_media(uuid, uuid, uuid, text, bigint, text, text, text),
  public.biz_product_media_remove(uuid, uuid, uuid), public.biz_product_media_arrange(uuid, uuid, jsonb), public.biz_products_reorder(uuid, uuid[]),
  public.market_search(text, text[], text, text, text, text, text, integer, integer), public.market_product(uuid), public.market_product_media_object(uuid),
  public.public_biz_products(text), public.admin_biz_products(text), public.market_save(uuid, boolean), public.market_my_saves()
  from public, anon, authenticated, service_role;
grant execute on function
  public.biz_product_save(uuid, uuid, jsonb, integer), public.biz_product_submit(uuid, uuid, integer),
  public.biz_product_media_remove(uuid, uuid, uuid), public.biz_product_media_arrange(uuid, uuid, jsonb), public.biz_products_reorder(uuid, uuid[]),
  public.admin_biz_products(text), public.market_save(uuid, boolean), public.market_my_saves()
  to authenticated;
grant execute on function public.service_register_biz_product_media(uuid, uuid, uuid, text, bigint, text, text, text) to service_role;
grant execute on function public.market_search(text, text[], text, text, text, text, text, integer, integer), public.market_product(uuid),
  public.market_product_media_object(uuid), public.public_biz_products(text) to anon, authenticated;
