-- Travel and tourism sectors. Additive and idempotent: one new industry group, six new categories, and two existing categories
-- (travel-tours, hotels-homestays) moved into the new group. Existing slugs and ids are kept, so every business keeps its category.
-- No table, column, function or policy changes. Rollback: supabase/rollback/000330_down.sql (NOT a migration).
insert into public.business_category_groups (slug, sort, icon, name_en, name_ms, name_ta) values
  ('travel-tourism', 125, 'globe', 'Travel and tourism', 'Pelancongan dan pengembaraan', 'பயணம் மற்றும் சுற்றுலா')
on conflict (slug) do nothing;

insert into public.business_categories (slug, group_slug, icon, halal_applicable, sort, name_en, name_ms, name_ta) values
  ('travel-tours', 'travel-tourism', 'globe', false, 12501, 'Travel agency and tours', 'Agensi pelancongan dan pakej', 'பயண முகவர் மற்றும் சுற்றுலா'),
  ('tour-operators', 'travel-tourism', 'flag', false, 12502, 'Tour operators and tour guides', 'Pengendali pelancongan dan pemandu pelancong', 'சுற்றுலா நடத்துநர்கள் மற்றும் வழிகாட்டிகள்'),
  ('hotels-homestays', 'travel-tourism', 'home', false, 12503, 'Hotels and homestays', 'Hotel dan inap desa', 'தங்கும் விடுதிகள் மற்றும் ஹோம்ஸ்டே'),
  ('resorts-guesthouses', 'travel-tourism', 'home', false, 12504, 'Resorts, chalets and guesthouses', 'Resort, chalet dan rumah tumpangan', 'ரிசார்ட், சாலெட் மற்றும் விருந்தினர் இல்லங்கள்'),
  ('tourism-attractions', 'travel-tourism', 'star', false, 12505, 'Attractions, experiences and activities', 'Tarikan, pengalaman dan aktiviti', 'சுற்றுலாத் தலங்கள், அனுபவங்கள் மற்றும் செயல்பாடுகள்'),
  ('tourist-transport', 'travel-tourism', 'car', false, 12506, 'Tourist transport and charters', 'Pengangkutan pelancong dan sewa carter', 'சுற்றுலாப் போக்குவரத்து மற்றும் வாடகை'),
  ('agro-ecotourism', 'travel-tourism', 'leaf', false, 12507, 'Agrotourism and ecotourism', 'Agro pelancongan dan eko pelancongan', 'வேளாண் மற்றும் சூழல் சுற்றுலா'),
  ('tourism-services', 'travel-tourism', 'users', false, 12508, 'Other tourism support services', 'Perkhidmatan sokongan pelancongan lain', 'பிற சுற்றுலா ஆதரவு சேவைகள்')
on conflict (slug) do update set group_slug = excluded.group_slug, sort = excluded.sort, name_ms = excluded.name_ms;
