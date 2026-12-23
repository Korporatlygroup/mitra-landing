-- ROLLBACK for 20260701000380_marketplace_products.sql. NOT a migration (never applied automatically).
-- NON-DESTRUCTIVE: photo records, saved listings and a full copy of biz_products (with the new fields and finished-work items) are first
-- copied to private.rollback_archive_000380_*. Storage objects are never touched. Finished-work items (kind 'project') then leave the live
-- table because the older rules cannot hold them. Running this twice fails on purpose rather than overwrite the archive.
-- Re-apply later: apply 20260701000380, then run the restore statements at the bottom of this file.
begin;
create table private.rollback_archive_000380_products as select * from public.biz_products;
create table private.rollback_archive_000380_media as select * from public.biz_product_media;
create table private.rollback_archive_000380_saves as select * from public.biz_product_saves;
alter table private.rollback_archive_000380_products enable row level security;
alter table private.rollback_archive_000380_media enable row level security;
alter table private.rollback_archive_000380_saves enable row level security;
drop function if exists public.market_save(uuid, boolean), public.market_my_saves();
drop function if exists public.market_search(text, text[], text, text, text, text, text, integer, integer), public.market_product(uuid), public.market_product_media_object(uuid);
drop function if exists public.service_register_biz_product_media(uuid, uuid, uuid, text, bigint, text, text, text);
drop function if exists public.biz_product_media_remove(uuid, uuid, uuid), public.biz_product_media_arrange(uuid, uuid, jsonb), public.biz_products_reorder(uuid, uuid[]);
drop function if exists private.market_card(uuid), private.market_visible(uuid);
drop table if exists public.biz_product_saves;
drop table if exists public.biz_product_media;

-- Finished work did not exist before: remove it, then restore the earlier definitions (bodies from 20260701000250 and 20260701000210).
delete from public.biz_products where kind = 'project';
drop index if exists public.biz_products_market;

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
    update public.biz_products set kind = v_kind, name = v_name, description = v_desc, price_cents = v_price, unit = v_unit,
      min_order = v_min, ask_for_quote = v_ask, category_id = v_cat, category_other = v_other, halal_status = v_halal,
      status = 'draft', review_note = null, version = version + 1, updated_at = now()
    where id = p_id returning * into r;
    perform private.write_audit('biz.product.updated', p_org, 'biz_product', r.id::text, jsonb_build_object('kind', v_kind));
  end if;
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status);
end;
$$;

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
  if not r.ask_for_quote and r.price_cents is null then perform private.raise_error('invalid', 'price_required'); end if;
  update public.biz_products set status = 'in_review', submitted_at = now(), review_note = null, version = version + 1, updated_at = now()
    where id = p_id returning * into r;
  perform private.write_audit('biz.product.submitted', p_org, 'biz_product', r.id::text, '{}'::jsonb);
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status);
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
drop function if exists private.clean_specs(jsonb);

alter table public.biz_products
  drop column price_from, drop column availability, drop column lead_time_days, drop column delivery_note,
  drop column specs, drop column project_date, drop column sort;
alter table public.biz_products drop constraint biz_products_kind_check;
alter table public.biz_products add constraint biz_products_kind_check check (kind in ('product', 'service'));

-- Grants as before (the revoke in the migration reset them).
grant execute on function public.biz_product_save(uuid, uuid, jsonb, integer), public.biz_product_submit(uuid, uuid, integer), public.admin_biz_products(text) to authenticated;
grant execute on function public.public_biz_products(text) to anon, authenticated;
commit;

-- RESTORE (after re-applying 20260701000380):
--   insert into public.biz_products select * from private.rollback_archive_000380_products where kind = 'project';
--   update public.biz_products p set price_from = a.price_from, availability = a.availability, lead_time_days = a.lead_time_days,
--     delivery_note = a.delivery_note, specs = a.specs, project_date = a.project_date, sort = a.sort
--     from private.rollback_archive_000380_products a where a.id = p.id;
--   insert into public.biz_product_media select * from private.rollback_archive_000380_media;
--   insert into public.biz_product_saves select * from private.rollback_archive_000380_saves;
