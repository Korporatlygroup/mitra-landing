-- ROLLBACK for 20260701000330_travel_tourism_categories.sql. NOT a migration (never applied automatically).
-- Moves the two older categories back, keeps (deactivates) the six new ones so businesses that already chose them stay valid.
begin;
update public.business_categories set group_slug = 'events-travel', sort = 12006 where slug = 'travel-tours';
update public.business_categories set group_slug = 'events-travel', sort = 12007 where slug = 'hotels-homestays';
update public.business_categories set active = false where slug in ('tour-operators','resorts-guesthouses','tourism-attractions','tourist-transport','agro-ecotourism','tourism-services')
  and not exists (select 1 from public.business_profile_categories pc where pc.category_id = business_categories.id);
-- Only when no business uses the group any more:
delete from public.business_category_groups g where g.slug = 'travel-tourism' and not exists (select 1 from public.business_categories c where c.group_slug = g.slug);
commit;
