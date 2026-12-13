-- "Other, please specify" custom tags, product categories and product halal status, and a Halal / Non-halal buyer filter.
--
-- 1. "Other": business profiles, listing services and examples, business products and partner catalogue drafts must say what
--    "Other" means. The text is stored as a custom tag beside the category. It never creates a category.
-- 2. Business products get a category (the subcategory; its group is the category shown in the form) and a self-declared halal
--    status, only for food categories. Existing products keep a null category and "not_specified".
-- 3. search_listings: halal = 'halal' | 'non_halal', from the reviewed public declaration or a live product. Nothing not
--    declared matches either. The private assistance-profile answer (gov_assistance_profiles.halal) is neither read nor changed.
--
-- Additive: new nullable or defaulted columns, re-declared or wrapped functions with unchanged public signatures. No row is
-- deleted or published by this migration.
-- Rollback: the previous application ignores the new columns and keys. It cannot choose "Other" without the text (the database
-- refuses it), so roll the application forward again for that. 'suitable' and 'certified' are still accepted by search_listings.

------------------------------------------------------------------------------------------------
-- Columns
------------------------------------------------------------------------------------------------
alter table public.business_profiles add column category_other text check (char_length(category_other) between 2 and 80);
alter table public.business_listings add column live_category_other text check (char_length(live_category_other) between 2 and 80);
alter table public.business_services add column category_other text check (char_length(category_other) between 2 and 80);
alter table public.business_portfolio add column category_other text check (char_length(category_other) between 2 and 80);
alter table public.biz_products
  add column category_id uuid references public.business_categories (id),
  add column category_other text check (char_length(category_other) between 2 and 80),
  add column halal_status text not null default 'not_specified' check (halal_status in ('halal', 'non_halal', 'not_specified'));
create index biz_products_category on public.biz_products (category_id) where status = 'live';

-- One rule for every "please specify" text: trimmed, 2 to 80 characters, one line, no hidden direction characters.
create function private.clean_other(p_val text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := private.clean_text(p_val, 2, 80, 'invalid_category_other');
begin
  if v ~ '[[:cntrl:]]' then perform private.raise_error('invalid', 'invalid_category_other'); end if;
  return v;
end;
$$;

------------------------------------------------------------------------------------------------
-- Business profile: the existing save function does everything it did; this wrapper adds the tag in the same transaction.
------------------------------------------------------------------------------------------------
alter function public.save_business_profile(uuid, jsonb) rename to save_business_profile_base;
alter function public.save_business_profile_base(uuid, jsonb) set schema private;

create function public.save_business_profile(p_org uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_other text;
  v_has boolean;
begin
  perform private.save_business_profile_base(p_org, p_data); -- authorisation and every other rule
  v_has := exists (select 1 from public.business_profile_categories pc join public.business_categories c on c.id = pc.category_id
                   where pc.org_id = p_org and c.slug = 'other');
  if p_data ? 'category_other' then
    v_other := private.clean_other(p_data ->> 'category_other');
  else
    select bp.category_other into v_other from public.business_profiles bp where bp.org_id = p_org;
  end if;
  if not v_has then
    v_other := null;
  elsif v_other is null and (p_data ? 'category_slug' or p_data ? 'category_slugs' or p_data ? 'category_other') then
    perform private.raise_error('invalid', 'category_other_required');
  end if;
  update public.business_profiles set category_other = v_other where org_id = p_org and category_other is distinct from v_other;
end;
$$;

------------------------------------------------------------------------------------------------
-- Listing draft: services and examples filed under "Other" keep their own text.
------------------------------------------------------------------------------------------------
alter function private.clean_listing_draft(jsonb, jsonb) rename to clean_listing_draft_base;

create function private.clean_listing_draft(p_cur jsonb, p_new jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb := private.clean_listing_draft_base(p_cur, p_new);
  k text;
  item jsonb;
  n bigint;
  v_other text;
begin
  -- The base function keeps every row and its order, so rows are matched by position.
  foreach k in array array['services', 'portfolio'] loop
    if p_new ? k then
      for item, n in select e.value, e.ordinality from jsonb_array_elements(p_new -> k) with ordinality e loop
        if item ->> 'category_slug' = 'other' then
          v_other := private.clean_other(item ->> 'category_other');
          if v_other is null then perform private.raise_error('invalid', 'category_other_required'); end if;
          v := jsonb_set(v, array[k, (n - 1)::text, 'category_other'], to_jsonb(v_other));
        end if;
      end loop;
    end if;
  end loop;
  return v;
end;
$$;

-- Published rows take the tag from the reviewed draft (apply_draft numbers them by their position in it).
create function private.fill_category_other()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select l.draft -> (tg_argv[0]) -> (new.sort - 1) ->> 'category_other' into new.category_other
  from public.business_listings l where l.org_id = new.org_id;
  return new;
end;
$$;
create trigger business_services_category_other before insert on public.business_services
  for each row execute function private.fill_category_other('services');
create trigger business_portfolio_category_other before insert on public.business_portfolio
  for each row execute function private.fill_category_other('portfolio');

-- The submitted snapshot carries the profile's tag; approval publishes it.
create function private.listing_category_other()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.review_status = 'pending_review' and old.review_status is distinct from 'pending_review' and new.draft ? 'profile' then
    new.draft := jsonb_set(new.draft, '{profile,category_other}',
      coalesce((select to_jsonb(bp.category_other) from public.business_profiles bp where bp.org_id = new.org_id), 'null'::jsonb));
  end if;
  if new.live_version is distinct from old.live_version then
    new.live_category_other := new.draft #>> '{profile,category_other}';
  end if;
  return new;
end;
$$;
create trigger business_listings_category_other before update on public.business_listings
  for each row execute function private.listing_category_other();

------------------------------------------------------------------------------------------------
-- Business products: category, "Other" text and self-declared halal status
------------------------------------------------------------------------------------------------
create or replace function public.biz_product_save(p_org uuid, p_id uuid, p_data jsonb, p_expected_version integer) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  r public.biz_products;
  v_kind text; v_name text; v_desc text; v_price integer; v_unit text; v_min integer; v_ask boolean;
  v_cat uuid; v_slug text; v_food boolean; v_other text; v_halal text;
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
  if v_kind not in ('product', 'service') or char_length(v_name) < 2 or char_length(v_name) > 120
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

  -- A key that is not sent keeps the stored value, so an older caller cannot wipe a category.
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

  if p_id is null then
    if (select count(*) from public.biz_products where org_id = p_org and status <> 'archived') >= 200 then
      perform private.raise_error('conflict', 'limit_reached');
    end if;
    insert into public.biz_products (org_id, kind, name, description, price_cents, unit, min_order, ask_for_quote,
      category_id, category_other, halal_status, created_by)
    values (p_org, v_kind, v_name, v_desc, v_price, v_unit, v_min, v_ask, v_cat, v_other, v_halal, auth.uid()) returning * into r;
    perform private.write_audit('biz.product.created', p_org, 'biz_product', r.id::text, jsonb_build_object('kind', v_kind));
  else
    -- A change always goes back to draft: what the public sees is only ever what MITRA reviewed.
    update public.biz_products set kind = v_kind, name = v_name, description = v_desc, price_cents = v_price, unit = v_unit,
      min_order = v_min, ask_for_quote = v_ask, category_id = v_cat, category_other = v_other, halal_status = v_halal,
      status = 'draft', review_note = null, version = version + 1, updated_at = now()
    where id = p_id returning * into r;
    perform private.write_audit('biz.product.updated', p_org, 'biz_product', r.id::text, jsonb_build_object('kind', v_kind));
  end if;
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status);
end;
$$;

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
      'category', private.category_json(x.category_id), 'category_other', x.category_other, 'halal_status', x.halal_status,
      'status', x.status, 'review_note', x.review_note, 'submitted_at', x.submitted_at, 'version', x.version) order by x.submitted_at nulls last, x.created_at)
    from (select p.*, o.name org_name from public.biz_products p join public.organisations o on o.id = p.org_id
          where (p_status is null and p.status <> 'archived' and p.status <> 'draft' or p.status = p_status) order by p.submitted_at nulls last, p.created_at limit 200) x
  ), '[]'::jsonb);
end;
$$;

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
      'category', private.category_json(p.category_id), 'category_other', p.category_other,
      'halal_status', nullif(p.halal_status, 'not_specified')) order by p.created_at)
    from public.biz_products p where p.org_id = v_org and p.status = 'live'), '[]'::jsonb);
end;
$$;

------------------------------------------------------------------------------------------------
-- Partner catalogue drafts: "other" needs its text before the product can be submitted. The text lives in the draft and
-- revision data with every other product field.
------------------------------------------------------------------------------------------------
alter function private.validate_product_data(jsonb, boolean) rename to validate_product_data_base;

create function private.validate_product_data(p_data jsonb, p_strict boolean default true)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e text[];
  v text;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then return private.validate_product_data_base(p_data, p_strict); end if;
  e := private.validate_product_data_base(p_data - 'category_other', p_strict);
  if jsonb_typeof(p_data -> 'category_other') in ('array', 'object', 'boolean', 'number') then
    return array_append(e, 'invalid_category_other'::text);
  end if;
  v := nullif(btrim(coalesce(p_data ->> 'category_other', '')), '');
  if v is not null and (char_length(v) < 2 or private.bad_text(v, 80) is not null or v ~ '[[:cntrl:]]') then
    e := array_append(e, 'invalid_category_other'::text);
  elsif v is null and p_strict and btrim(coalesce(p_data ->> 'category_slug', '')) = 'other' then
    e := array_append(e, 'category_other_required'::text);
  end if;
  return e;
end;
$$;

------------------------------------------------------------------------------------------------
-- Public read path: listing_json as before, plus the custom tags and whether live products declare halal or non-halal.
------------------------------------------------------------------------------------------------
create or replace function private.listing_json(p_org uuid, p_detail boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l public.business_listings;
  v jsonb;
  v_food boolean;
  v_halal jsonb;
begin
  select * into l from public.business_listings where org_id = p_org;
  v_food := exists (select 1 from public.business_listing_categories lc join public.business_categories c on c.id = lc.category_id
                    where lc.org_id = p_org and c.halal_applicable);
  -- The halal declaration is never shown for a business without a food-related category, nor when nothing was declared.
  if v_food and l.live_halal_status <> 'not_provided' then
    v_halal := jsonb_build_object('status', l.live_halal_status, 'expiry', l.live_halal_expiry,
      'expired', coalesce(l.live_halal_expiry < current_date, false));
    if p_detail then
      v_halal := v_halal || jsonb_build_object('issuer', l.live_halal_issuer, 'cert_ref', l.live_halal_cert_ref);
    end if;
  end if;
  v := jsonb_build_object(
    'slug', l.slug, 'name', l.live_name,
    'category', private.category_json(l.live_category_id),
    'categories', coalesce((select jsonb_agg(private.category_json(lc.category_id) order by lc.position)
                            from public.business_listing_categories lc where lc.org_id = p_org), '[]'::jsonb),
    'category_other', l.live_category_other,
    'country', l.live_country, 'region', l.live_region,
    'state', l.live_state, 'district', l.live_district, 'headline', l.live_headline,
    'halal', v_halal,
    'product_halal', exists (select 1 from public.biz_products p where p.org_id = p_org and p.status = 'live' and p.halal_status = 'halal'),
    'product_non_halal', exists (select 1 from public.biz_products p where p.org_id = p_org and p.status = 'live' and p.halal_status = 'non_halal'),
    'accepting_requests', l.accepting_requests, 'published_at', l.published_at,
    'services', coalesce((select jsonb_agg(s.name order by s.sort) from public.business_services s where s.org_id = p_org), '[]'::jsonb),
    'serves_nationwide', exists (select 1 from public.business_services s where s.org_id = p_org and s.nationwide),
    'serves_states', coalesce((select jsonb_agg(distinct a order by a) from public.business_services s, unnest(s.areas) a where s.org_id = p_org), '[]'::jsonb),
    'reviewed', coalesce((select jsonb_agg(jsonb_build_object('claim_type', vc.claim_type, 'decided_at', vc.decided_at) order by vc.claim_type)
                          from public.verification_claims vc where vc.org_id = p_org and vc.status = 'approved'), '[]'::jsonb));
  if not p_detail then
    return v || jsonb_build_object('summary', left(l.live_description, 200));
  end if;
  return v || jsonb_build_object(
    'description', l.live_description,
    'links', l.live_links, 'hours', l.live_hours,
    'phone', case when l.live_show_phone then l.live_phone end,
    'email', case when l.live_show_email then l.live_email end,
    'service_details', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'description', s.description,
        'category_slug', sc.slug, 'category_other', s.category_other, 'nationwide', s.nationwide, 'areas', s.areas,
        'min_order_qty', s.min_order_qty, 'min_order_unit', s.min_order_unit, 'lead_time_days', s.lead_time_days,
        'capacity_note', s.capacity_note) order by s.sort)
      from public.business_services s join public.business_categories sc on sc.id = s.category_id where s.org_id = p_org), '[]'::jsonb),
    'portfolio', coalesce((select jsonb_agg(jsonb_build_object('title', p.title, 'description', p.description,
        'category_slug', pc.slug, 'category', case when pc.id is not null then private.category_json(pc.id) end,
        'category_other', p.category_other, 'project_date', p.project_date) order by p.sort)
      from public.business_portfolio p left join public.business_categories pc on pc.id = p.category_id
      where p.org_id = p_org), '[]'::jsonb));
end;
$$;

-- Directory search, same signature as before. Changes:
--   p_halal: 'halal' (the public declaration says halal, or a live food product does) or 'non_halal' (likewise). Not specified
--            matches neither. 'suitable' (older name for 'halal') and 'certified' (a declared certificate not yet expired) still work.
--   categories also match live products, and 'food-beverage' (the broad "Food and beverage" choice) covers the whole food group.
--   p_q also matches custom "Other" texts and product category names.
create or replace function public.search_listings(p_q text default null, p_category text default null, p_state text default null,
  p_limit integer default 12, p_offset integer default 0, p_categories text[] default null, p_country text default null,
  p_halal text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := private.clean_text(p_q, 0, 80, 'invalid_query');
  v_limit integer := least(greatest(coalesce(p_limit, 12), 1), 24);
  v_off integer := least(greatest(coalesce(p_offset, 0), 0), 1000);
  v_country text := upper(nullif(btrim(coalesce(p_country, '')), ''));
  v_halal text := case when p_halal = 'suitable' then 'halal' else p_halal end;
  v_cats text[];
  v_pat text;
  v_total integer;
  v_items jsonb;
begin
  if p_category is not null and p_category !~ '^[a-z0-9-]{2,40}$' then perform private.raise_error('invalid', 'invalid_category'); end if;
  if p_categories is not null and (cardinality(p_categories) > 20
     or exists (select 1 from unnest(p_categories) x where x is null or x !~ '^[a-z0-9-]{2,40}$')) then
    perform private.raise_error('invalid', 'invalid_category');
  end if;
  if v_country is not null and not private.valid_country(v_country) then perform private.raise_error('invalid', 'invalid_country'); end if;
  if p_state is not null and (not private.valid_state(p_state) or coalesce(v_country, 'MY') <> 'MY') then
    perform private.raise_error('invalid', 'invalid_state');
  end if;
  if v_halal is not null and v_halal not in ('halal', 'non_halal', 'certified') then perform private.raise_error('invalid', 'invalid_halal'); end if;
  select array_agg(distinct x) into v_cats
  from unnest(coalesce(p_categories, '{}'::text[]) || case when p_category is not null then array[p_category] else '{}'::text[] end) x;
  if 'food-beverage' = any (v_cats) then
    select v_cats || array_agg(c.slug) into v_cats from public.business_categories c where c.group_slug = 'food-drink' and c.active;
  end if;
  v_pat := '%' || replace(replace(replace(coalesce(v_q, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';

  with base as (
    select l.org_id, l.published_at, (v_q is not null and l.live_name ilike v_pat) as name_hit
    from public.business_listings l
    join public.organisations o on o.id = l.org_id and o.status = 'active'
    where l.live_status = 'published'
      and (v_country is null or l.live_country = v_country)
      and (v_cats is null
           or exists (select 1 from public.business_listing_categories lc join public.business_categories c on c.id = lc.category_id
                      where lc.org_id = l.org_id and c.slug = any (v_cats))
           or exists (select 1 from public.business_services s join public.business_categories sc on sc.id = s.category_id
                      where s.org_id = l.org_id and sc.slug = any (v_cats))
           or exists (select 1 from public.biz_products p join public.business_categories pc on pc.id = p.category_id
                      where p.org_id = l.org_id and p.status = 'live' and pc.slug = any (v_cats)))
      and (p_state is null or (l.live_country = 'MY' and (l.live_state = p_state
           or exists (select 1 from public.business_services s where s.org_id = l.org_id and (s.nationwide or p_state = any (s.areas))))))
      and (v_halal is null
           or (exists (select 1 from public.business_listing_categories lc join public.business_categories c on c.id = lc.category_id
                       where lc.org_id = l.org_id and c.halal_applicable)
               and ((v_halal = 'halal' and (l.live_halal_status = 'self_declared_suitable'
                      or (l.live_halal_status = 'certified_declared' and (l.live_halal_expiry is null or l.live_halal_expiry >= current_date))))
                    or (v_halal = 'non_halal' and l.live_halal_status = 'not_halal')
                    or (v_halal = 'certified' and l.live_halal_status = 'certified_declared'
                        and (l.live_halal_expiry is null or l.live_halal_expiry >= current_date))))
           or exists (select 1 from public.biz_products p join public.business_categories pc on pc.id = p.category_id and pc.halal_applicable
                      where p.org_id = l.org_id and p.status = 'live' and p.halal_status = v_halal))
      and (v_q is null or l.live_name ilike v_pat or l.live_headline ilike v_pat or l.live_description ilike v_pat
           or l.live_category_other ilike v_pat
           or exists (select 1 from public.business_services s where s.org_id = l.org_id
                      and (s.name ilike v_pat or s.description ilike v_pat or s.category_other ilike v_pat))
           or exists (select 1 from public.business_listing_categories lc join public.business_categories c on c.id = lc.category_id
                      where lc.org_id = l.org_id and (c.name_en ilike v_pat or c.name_ms ilike v_pat or c.name_ta ilike v_pat))
           or exists (select 1 from public.biz_products p left join public.business_categories pc on pc.id = p.category_id
                      where p.org_id = l.org_id and p.status = 'live'
                      and (p.name ilike v_pat or p.description ilike v_pat or p.category_other ilike v_pat
                           or pc.name_en ilike v_pat or pc.name_ms ilike v_pat or pc.name_ta ilike v_pat)))
  )
  select (select count(*) from base),
         coalesce((select jsonb_agg(private.listing_json(x.org_id, false) order by x.rn)
                   from (select b.org_id, row_number() over (order by b.name_hit desc, b.published_at desc, b.org_id) rn from base b) x
                   where x.rn > v_off and x.rn <= v_off + v_limit), '[]'::jsonb)
  into v_total, v_items;

  return jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_off, 'items', v_items,
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('slug', g.slug, 'name_en', g.name_en, 'name_ms', g.name_ms, 'name_ta', g.name_ta,
                 'icon', g.icon) order by g.sort, g.slug), '[]'::jsonb) from public.business_category_groups g),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'name_en', c.name_en, 'name_ms', c.name_ms, 'name_ta', c.name_ta,
                     'group_slug', c.group_slug, 'icon', c.icon, 'halal_applicable', c.halal_applicable, 'n', coalesce(n.n, 0))
                     order by c.sort, c.slug), '[]'::jsonb)
                   from public.business_categories c
                   left join (select lc.category_id, count(*)::integer n from public.business_listing_categories lc
                              join public.business_listings bl on bl.org_id = lc.org_id and bl.live_status = 'published'
                              join public.organisations o on o.id = bl.org_id and o.status = 'active'
                              group by lc.category_id) n on n.category_id = c.id
                   where c.active));
end;
$$;

------------------------------------------------------------------------------------------------
-- Grants: nothing new is reachable except through the public functions, which keep their grants.
------------------------------------------------------------------------------------------------
revoke all on function private.clean_other(text), private.save_business_profile_base(uuid, jsonb),
  private.clean_listing_draft(jsonb, jsonb), private.clean_listing_draft_base(jsonb, jsonb), private.fill_category_other(),
  private.listing_category_other(), private.validate_product_data(jsonb, boolean), private.validate_product_data_base(jsonb, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.save_business_profile(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.save_business_profile(uuid, jsonb) to authenticated;
