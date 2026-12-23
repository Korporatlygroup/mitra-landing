-- Owner decision, 23 December 2026: products, services and recent work publish as soon as the business presses Publish.
-- The business page itself still needs INOK approval (private.market_visible is unchanged).
-- INOK keeps a takedown: an item an administrator sent back or rejected is "held", and publishing it again needs approval.
-- ROLLBACK: supabase/rollback/000390_down.sql

alter table public.biz_products add column held boolean not null default false;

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
  update public.biz_products set status = case when held then 'in_review' else 'live' end, submitted_at = now(), review_note = null, version = version + 1, updated_at = now()
    where id = p_id returning * into r;
  perform private.write_audit('biz.product.submitted', p_org, 'biz_product', r.id::text, '{}'::jsonb);
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status);
end;
$$;

create or replace function public.admin_biz_product_decide(p_id uuid, p_decision text, p_note text, p_expected_version integer) returns void
language plpgsql security definer set search_path = '' as
$$
declare r public.biz_products; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_status text;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_platform_permission('listing:review') then perform private.raise_error('not_found'); end if;
  if p_decision not in ('approve', 'request_changes', 'reject') then perform private.raise_error('invalid', 'decision'); end if;
  if char_length(coalesce(v_note, '')) > 500 or (p_decision <> 'approve' and char_length(coalesce(v_note, '')) < 5) then
    perform private.raise_error('invalid', 'reason');
  end if;
  select * into r from public.biz_products where id = p_id for update;
  if r.id is null then perform private.raise_error('not_found'); end if;
  if r.version <> p_expected_version then perform private.raise_error('conflict', 'stale_version'); end if;
  -- Waiting items take any decision. A published item can only be taken down (changes or reject).
  if not (r.status = 'in_review' or (r.status = 'live' and p_decision <> 'approve')) then perform private.raise_error('conflict', 'already_decided'); end if;
  v_status := case p_decision when 'approve' then 'live' when 'request_changes' then 'changes_requested' else 'rejected' end;
  update public.biz_products set status = v_status, held = (p_decision <> 'approve'), review_note = v_note, reviewed_by = auth.uid(), reviewed_at = now(),
    version = version + 1, updated_at = now() where id = p_id;
  perform private.write_audit('biz.product.' || p_decision, r.org_id, 'biz_product', p_id::text, jsonb_build_object('status', v_status));
end;
$$;

create or replace function public.service_register_biz_product_media(p_org uuid, p_user uuid, p_product uuid, p_mime text, p_size bigint, p_sha256 text,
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
  update public.biz_products set status = case when status = 'live' then 'live' else 'draft' end, review_note = null, version = version + 1, updated_at = now() where id = p_product returning * into r;
  perform private.write_audit('biz.product.media_added', p_org, 'biz_product', p_product::text, '{}'::jsonb);
  return jsonb_build_object('id', v_id, 'version', r.version, 'status', r.status);
end;
$$;

create or replace function public.biz_product_media_arrange(p_org uuid, p_product uuid, p_items jsonb) returns jsonb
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
    update public.biz_products set status = case when status = 'live' then 'live' else 'draft' end, review_note = null, version = version + 1, updated_at = now() where id = p_product returning * into r;
  else
    update public.biz_products set version = version + 1, updated_at = now() where id = p_product returning * into r;
  end if;
  perform private.write_audit('biz.product.media_arranged', p_org, 'biz_product', p_product::text, '{}'::jsonb);
  return jsonb_build_object('version', r.version, 'status', r.status);
end;
$$;

-- Items already waiting were sent by their owners to be published.
update public.biz_products set status = 'live', version = version + 1, updated_at = now() where status = 'in_review';
