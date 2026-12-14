-- Directory text search (UAT-02, 14 December): p_q also matches the public location of a listing (state, district, and the city or
-- region of a business outside Malaysia) and the category names of its services. Same signature and filters as migration 250;
-- only published listings of active organisations are searched, and only fields that the public profile already shows.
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
           or l.live_state ilike v_pat or l.live_district ilike v_pat or l.live_region ilike v_pat
           or exists (select 1 from public.business_services s join public.business_categories sc on sc.id = s.category_id
                      where s.org_id = l.org_id and (sc.name_en ilike v_pat or sc.name_ms ilike v_pat or sc.name_ta ilike v_pat))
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
