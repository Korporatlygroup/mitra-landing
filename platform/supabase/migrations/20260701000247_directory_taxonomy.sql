-- Directory taxonomy, operating country and a public halal declaration.
--
-- 1. Categories: about 100 business categories in 14 industry groups (stable slugs, en/ms/ta labels, sort, icon key). Every
--    existing slug is kept (with its id, so every existing reference stays valid) and placed in a group.
-- 2. A business may hold up to three categories (business_profile_categories). The primary stays in business_profiles.category_id
--    (kept in step by a trigger, so no writer can lose it); the published snapshot has its own copy (business_listing_categories).
-- 3. Operating country (ISO 3166-1 alpha-2, default MY) on business profiles and the published listing; incorporation country
--    on the profile only (never public). Malaysian state stays as it is (MY only); other countries use free region text.
-- 4. A halal declaration for food-related categories only: certified_declared, self_declared_suitable, not_halal, not_provided,
--    with optional issuing organisation, certificate reference and expiry. It is the business's own declaration (INOK does not
--    verify it) and is published only through the reviewed listing snapshot, only when a food-related category applies.
--    The private assistance-profile answer (gov_assistance_profiles.halal) is a different field and is neither read nor changed.
--
-- Additive: new tables, new nullable or defaulted columns, re-declared functions. No row is deleted; no state value is changed.
-- search_listings gains optional parameters (old named-argument calls keep working).
-- Rollback: the previous application ignores the new tables and columns, and its named-argument calls work with the new
-- search_listings, so no function has to be restored (recreating the old signature beside the new one would make calls ambiguous).
-- The previous home page asks for every active category one by one: when rolling back, also set active = false on the new categories.

------------------------------------------------------------------------------------------------
-- 1. Groups and categories
------------------------------------------------------------------------------------------------
create table public.business_category_groups (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  name_en text not null check (char_length(name_en) between 2 and 120),
  name_ms text not null check (char_length(name_ms) between 2 and 120),
  name_ta text not null check (char_length(name_ta) between 2 and 120),
  icon text not null check (icon ~ '^[a-z-]{2,20}$'),
  sort integer not null default 100
);

alter table public.business_categories
  add column group_slug text references public.business_category_groups (slug),
  add column name_ms text check (char_length(name_ms) between 2 and 120),
  add column icon text not null default 'grid' check (icon ~ '^[a-z-]{2,20}$'),
  add column halal_applicable boolean not null default false;

-- Groups and categories (generated from one taxonomy source; the same labels are in messages/*.json under `categories`).
insert into public.business_category_groups (slug, sort, icon, name_en, name_ms, name_ta) values
  ('food-drink', 10, 'utensils', 'Food and drink', 'Makanan dan minuman', 'உணவு மற்றும் பானம்'),
  ('retail-trade', 20, 'store', 'Retail and trade', 'Runcit dan perdagangan', 'சில்லறை மற்றும் வர்த்தகம்'),
  ('fashion-textiles', 30, 'shirt', 'Fashion and textiles', 'Fesyen dan tekstil', 'ஃபேஷன் மற்றும் ஜவுளி'),
  ('health-beauty', 40, 'heart', 'Health and beauty', 'Kesihatan dan kecantikan', 'சுகாதாரம் மற்றும் அழகு'),
  ('home-property', 50, 'home', 'Home, building and property', 'Rumah, binaan dan hartanah', 'வீடு, கட்டுமானம் மற்றும் சொத்து'),
  ('business-services', 60, 'scale', 'Business and professional services', 'Perkhidmatan perniagaan dan profesional', 'வணிக மற்றும் தொழில்முறை சேவைகள்'),
  ('tech-creative', 70, 'globe', 'Technology, media and creative', 'Teknologi, media dan kreatif', 'தொழில்நுட்பம், ஊடகம் மற்றும் படைப்பாக்கம்'),
  ('education', 80, 'book', 'Education and training', 'Pendidikan dan latihan', 'கல்வி மற்றும் பயிற்சி'),
  ('industry', 90, 'layers', 'Manufacturing and industry', 'Pembuatan dan industri', 'உற்பத்தி மற்றும் தொழில்துறை'),
  ('agriculture-fisheries', 100, 'leaf', 'Agriculture and fisheries', 'Pertanian dan perikanan', 'விவசாயம் மற்றும் மீன்வளம்'),
  ('transport-automotive', 110, 'truck', 'Transport and automotive', 'Pengangkutan dan automotif', 'போக்குவரத்து மற்றும் வாகனம்'),
  ('events-travel', 120, 'calendar', 'Events, travel and hospitality', 'Acara, pelancongan dan hospitaliti', 'நிகழ்வுகள், பயணம் மற்றும் விருந்தோம்பல்'),
  ('personal-community', 130, 'users', 'Personal and community services', 'Perkhidmatan peribadi dan komuniti', 'தனிநபர் மற்றும் சமூக சேவைகள்'),
  ('other', 900, 'grid', 'Other', 'Lain-lain', 'மற்றவை');

-- Existing slugs keep their id (and so every assignment); only the new columns and the sort order are set on them.
insert into public.business_categories (slug, group_slug, icon, halal_applicable, sort, name_en, name_ms, name_ta) values
  ('food-beverage', 'food-drink', 'utensils', true, 1001, 'Food and beverage', 'Makanan dan minuman', 'உணவு மற்றும் பானங்கள்'),
  ('restaurants', 'food-drink', 'utensils', true, 1002, 'Restaurants and cafes', 'Restoran dan kafe', 'உணவகங்கள் மற்றும் கஃபேக்கள்'),
  ('hawker-stalls', 'food-drink', 'store', true, 1003, 'Hawker and food stalls', 'Gerai makanan dan penjaja', 'உணவுக் கடைகள் மற்றும் தள்ளுவண்டிகள்'),
  ('catering', 'food-drink', 'utensils', true, 1004, 'Catering', 'Katering', 'கேட்டரிங்'),
  ('bakery', 'food-drink', 'cup', true, 1005, 'Bakery and cakes', 'Bakeri dan kek', 'பேக்கரி மற்றும் கேக்குகள்'),
  ('home-food', 'food-drink', 'home', true, 1006, 'Home-cooked food and snacks', 'Makanan dan kuih buatan rumah', 'வீட்டுச் சமையல் உணவு மற்றும் தின்பண்டங்கள்'),
  ('beverages', 'food-drink', 'cup', true, 1007, 'Beverages and drinks', 'Minuman', 'பானங்கள்'),
  ('grocery', 'food-drink', 'store', true, 1008, 'Grocery and provision shops', 'Kedai runcit dan barangan dapur', 'மளிகைக் கடைகள்'),
  ('food-manufacturing', 'food-drink', 'layers', true, 1009, 'Food manufacturing and processing', 'Pembuatan dan pemprosesan makanan', 'உணவு உற்பத்தி மற்றும் பதப்படுத்துதல்'),
  ('food-distribution', 'food-drink', 'truck', true, 1010, 'Food distribution and wholesale', 'Pengedaran dan pemborongan makanan', 'உணவு விநியோகம் மற்றும் மொத்த விற்பனை'),
  ('spices-condiments', 'food-drink', 'utensils', true, 1011, 'Spices, sauces and condiments', 'Rempah, sos dan perasa', 'மசாலா, சாஸ் மற்றும் சுவையூட்டிகள்'),
  ('frozen-packaged-food', 'food-drink', 'box', true, 1012, 'Frozen and packaged food', 'Makanan sejuk beku dan berbungkus', 'உறைந்த மற்றும் பொதி செய்யப்பட்ட உணவு'),
  ('retail-shop', 'retail-trade', 'store', false, 2001, 'Retail shop', 'Kedai runcit', 'சில்லறை கடை'),
  ('wholesale-trading', 'retail-trade', 'box', false, 2002, 'Wholesale and trading', 'Pemborongan dan perdagangan', 'மொத்த விற்பனை மற்றும் வர்த்தகம்'),
  ('online-store', 'retail-trade', 'globe', false, 2003, 'Online store and e-commerce', 'Kedai dalam talian dan e-dagang', 'இணையக் கடை மற்றும் மின் வணிகம்'),
  ('import-export', 'retail-trade', 'globe', false, 2004, 'Import and export', 'Import dan eksport', 'இறக்குமதி மற்றும் ஏற்றுமதி'),
  ('electronics-phones', 'retail-trade', 'phone', false, 2005, 'Electronics and phones', 'Elektronik dan telefon', 'மின்னணு பொருட்கள் மற்றும் கைபேசிகள்'),
  ('hardware-building-supplies', 'retail-trade', 'wrench', false, 2006, 'Hardware and building supplies', 'Perkakasan dan bahan binaan', 'வன்பொருள் மற்றும் கட்டுமானப் பொருட்கள்'),
  ('furniture-furnishing', 'retail-trade', 'home', false, 2007, 'Furniture and home furnishing', 'Perabot dan kelengkapan rumah', 'தளபாடங்கள் மற்றும் வீட்டு அலங்காரப் பொருட்கள்'),
  ('books-stationery', 'retail-trade', 'book', false, 2008, 'Books and stationery', 'Buku dan alat tulis', 'புத்தகங்கள் மற்றும் எழுதுபொருட்கள்'),
  ('gifts-souvenirs', 'retail-trade', 'star', false, 2009, 'Gifts and souvenirs', 'Hadiah dan cenderamata', 'பரிசுப் பொருட்கள் மற்றும் நினைவுப் பொருட்கள்'),
  ('religious-items', 'retail-trade', 'star', false, 2010, 'Prayer and religious items', 'Barangan keagamaan dan sembahyang', 'பூஜை மற்றும் சமயப் பொருட்கள்'),
  ('tailoring-apparel', 'fashion-textiles', 'shirt', false, 3001, 'Tailoring and apparel', 'Jahitan dan pakaian', 'தையல் மற்றும் ஆடை'),
  ('clothing-fashion', 'fashion-textiles', 'shirt', false, 3002, 'Clothing and fashion', 'Pakaian dan fesyen', 'ஆடைகள் மற்றும் ஃபேஷன்'),
  ('traditional-wear', 'fashion-textiles', 'shirt', false, 3003, 'Traditional and festive wear', 'Pakaian tradisional dan perayaan', 'பாரம்பரிய மற்றும் பண்டிகை ஆடைகள்'),
  ('textiles-fabrics', 'fashion-textiles', 'layers', false, 3004, 'Textiles and fabrics', 'Tekstil dan fabrik', 'ஜவுளி மற்றும் துணிகள்'),
  ('footwear-bags', 'fashion-textiles', 'box', false, 3005, 'Shoes and bags', 'Kasut dan beg', 'காலணிகள் மற்றும் பைகள்'),
  ('jewellery', 'fashion-textiles', 'star', false, 3006, 'Jewellery and gold', 'Barang kemas dan emas', 'நகைகள் மற்றும் தங்கம்'),
  ('beauty-wellness', 'health-beauty', 'heart', false, 4001, 'Beauty and wellness', 'Kecantikan dan kesihatan', 'அழகு மற்றும் நலம்'),
  ('hair-salon-barber', 'health-beauty', 'heart', false, 4002, 'Hair salon and barber', 'Salun rambut dan kedai gunting', 'முடி அலங்கார நிலையம் மற்றும் முடி திருத்தகம்'),
  ('spa-massage', 'health-beauty', 'heart', false, 4003, 'Spa and massage', 'Spa dan urutan', 'ஸ்பா மற்றும் மசாஜ்'),
  ('cosmetics-skincare', 'health-beauty', 'heart', false, 4004, 'Cosmetics and skincare', 'Kosmetik dan penjagaan kulit', 'அழகுசாதனப் பொருட்கள் மற்றும் சருமப் பராமரிப்பு'),
  ('clinics-medical', 'health-beauty', 'plus', false, 4005, 'Clinics and medical services', 'Klinik dan perkhidmatan perubatan', 'மருத்துவமனைகள் மற்றும் மருத்துவ சேவைகள்'),
  ('pharmacy-health-products', 'health-beauty', 'plus', false, 4006, 'Pharmacy and health products', 'Farmasi dan produk kesihatan', 'மருந்தகம் மற்றும் சுகாதாரப் பொருட்கள்'),
  ('traditional-medicine', 'health-beauty', 'leaf', false, 4007, 'Traditional and Ayurvedic medicine', 'Perubatan tradisional dan Ayurveda', 'பாரம்பரிய மற்றும் ஆயுர்வேத மருத்துவம்'),
  ('fitness-sports', 'health-beauty', 'heart', false, 4008, 'Fitness and sports', 'Kecergasan dan sukan', 'உடற்பயிற்சி மற்றும் விளையாட்டு'),
  ('home-services', 'home-property', 'settings', false, 5001, 'Home and repair services', 'Perkhidmatan rumah dan pembaikan', 'வீட்டுச் சேவைகள்'),
  ('renovation-construction', 'home-property', 'wrench', false, 5002, 'Renovation and construction', 'Pengubahsuaian dan pembinaan', 'புதுப்பித்தல் மற்றும் கட்டுமானம்'),
  ('electrical-services', 'home-property', 'wrench', false, 5003, 'Electrical services', 'Perkhidmatan elektrik', 'மின் சேவைகள்'),
  ('plumbing', 'home-property', 'wrench', false, 5004, 'Plumbing', 'Paip dan pembetungan', 'குழாய் பொருத்தும் சேவைகள்'),
  ('air-conditioning', 'home-property', 'settings', false, 5005, 'Air-conditioning', 'Penyaman udara', 'குளிரூட்டி சேவைகள்'),
  ('cleaning-services', 'home-property', 'home', false, 5006, 'Cleaning services', 'Perkhidmatan pembersihan', 'சுத்தம் செய்யும் சேவைகள்'),
  ('pest-control', 'home-property', 'shield', false, 5007, 'Pest control', 'Kawalan perosak', 'பூச்சிக் கட்டுப்பாடு'),
  ('interior-design', 'home-property', 'home', false, 5008, 'Interior design', 'Reka bentuk dalaman', 'உள்ளக வடிவமைப்பு'),
  ('landscaping-gardening', 'home-property', 'leaf', false, 5009, 'Landscaping and gardening', 'Landskap dan berkebun', 'நிலவடிவமைப்பு மற்றும் தோட்டக்கலை'),
  ('property-real-estate', 'home-property', 'home', false, 5010, 'Property and real estate', 'Hartanah', 'சொத்து மற்றும் மனை வணிகம்'),
  ('security-services', 'home-property', 'shield', false, 5011, 'Security services', 'Perkhidmatan keselamatan', 'பாதுகாப்புச் சேவைகள்'),
  ('professional-services', 'business-services', 'scale', false, 6001, 'Professional services', 'Perkhidmatan profesional', 'தொழில்முறை சேவைகள்'),
  ('accounting-tax', 'business-services', 'money', false, 6002, 'Accounting and tax', 'Perakaunan dan cukai', 'கணக்கியல் மற்றும் வரி'),
  ('legal-services', 'business-services', 'scale', false, 6003, 'Legal services', 'Perkhidmatan guaman', 'சட்டச் சேவைகள்'),
  ('business-consulting', 'business-services', 'target', false, 6004, 'Business consulting', 'Perundingan perniagaan', 'வணிக ஆலோசனை'),
  ('marketing-advertising', 'business-services', 'target', false, 6005, 'Marketing and advertising', 'Pemasaran dan pengiklanan', 'சந்தைப்படுத்தல் மற்றும் விளம்பரம்'),
  ('printing-signage', 'business-services', 'printer', false, 6006, 'Printing and signage', 'Percetakan dan papan tanda', 'அச்சிடுதல் மற்றும் விளம்பரப் பலகைகள்'),
  ('recruitment-staffing', 'business-services', 'users', false, 6007, 'Recruitment and staffing', 'Pengambilan dan penyediaan pekerja', 'ஆட்சேர்ப்பு மற்றும் பணியாளர் சேவைகள்'),
  ('insurance-agency', 'business-services', 'shield', false, 6008, 'Insurance agency', 'Agensi insurans', 'காப்பீட்டு முகவர்'),
  ('translation-interpreting', 'business-services', 'message', false, 6009, 'Translation and interpreting', 'Terjemahan dan jurubahasa', 'மொழிபெயர்ப்பு மற்றும் உரைபெயர்ப்பு'),
  ('tech-digital', 'tech-creative', 'globe', false, 7001, 'Technology and digital', 'Teknologi dan digital', 'தொழில்நுட்பம் மற்றும் டிஜிட்டல்'),
  ('software-apps', 'tech-creative', 'panel', false, 7002, 'Software and app development', 'Pembangunan perisian dan aplikasi', 'மென்பொருள் மற்றும் செயலி உருவாக்கம்'),
  ('website-design', 'tech-creative', 'globe', false, 7003, 'Website design', 'Reka bentuk laman web', 'இணையதள வடிவமைப்பு'),
  ('it-support-repair', 'tech-creative', 'wrench', false, 7004, 'IT support and computer repair', 'Sokongan IT dan pembaikan komputer', 'தகவல் தொழில்நுட்ப ஆதரவு மற்றும் கணினி பழுதுபார்ப்பு'),
  ('photography-video', 'tech-creative', 'camera', false, 7005, 'Photography and video', 'Fotografi dan video', 'புகைப்படம் மற்றும் காணொளி'),
  ('graphic-design', 'tech-creative', 'image', false, 7006, 'Graphic design', 'Reka bentuk grafik', 'வரைகலை வடிவமைப்பு'),
  ('digital-marketing', 'tech-creative', 'trend', false, 7007, 'Digital marketing and social media', 'Pemasaran digital dan media sosial', 'டிஜிட்டல் சந்தைப்படுத்தல் மற்றும் சமூக ஊடகம்'),
  ('education-training', 'education', 'book', false, 8001, 'Education and training', 'Pendidikan dan latihan', 'கல்வி மற்றும் பயிற்சி'),
  ('tuition-coaching', 'education', 'book', false, 8002, 'Tuition and coaching', 'Tuisyen dan bimbingan', 'தனிப்பயிற்சி மற்றும் வழிகாட்டல்'),
  ('language-classes', 'education', 'message', false, 8003, 'Language classes', 'Kelas bahasa', 'மொழி வகுப்புகள்'),
  ('music-dance-arts', 'education', 'star', false, 8004, 'Music, dance and arts classes', 'Kelas muzik, tarian dan seni', 'இசை, நடனம் மற்றும் கலை வகுப்புகள்'),
  ('vocational-skills', 'education', 'wrench', false, 8005, 'Vocational and skills training', 'Latihan vokasional dan kemahiran', 'தொழிற்கல்வி மற்றும் திறன் பயிற்சி'),
  ('childcare-preschool', 'education', 'users', false, 8006, 'Childcare and preschool', 'Taska dan tadika', 'குழந்தைப் பராமரிப்பு மற்றும் பாலர் பள்ளி'),
  ('manufacturing', 'industry', 'layers', false, 9001, 'Manufacturing and crafts', 'Pembuatan dan kraf', 'உற்பத்தி மற்றும் கைவினை'),
  ('handicrafts', 'industry', 'star', false, 9002, 'Handicrafts', 'Kraftangan', 'கைவினைப் பொருட்கள்'),
  ('metal-fabrication', 'industry', 'wrench', false, 9003, 'Metal fabrication and welding', 'Fabrikasi logam dan kimpalan', 'உலோக உருவாக்கம் மற்றும் பற்றவைப்பு'),
  ('woodwork-furniture-making', 'industry', 'wrench', false, 9004, 'Woodwork and furniture making', 'Kerja kayu dan pembuatan perabot', 'மரவேலை மற்றும் தளபாடத் தயாரிப்பு'),
  ('packaging-plastics', 'industry', 'box', false, 9005, 'Packaging and plastics', 'Pembungkusan dan plastik', 'பொதியிடல் மற்றும் பிளாஸ்டிக்'),
  ('chemicals-cleaning-products', 'industry', 'layers', false, 9006, 'Chemicals and cleaning products', 'Bahan kimia dan produk pembersihan', 'இரசாயனங்கள் மற்றும் சுத்தப்படுத்தும் பொருட்கள்'),
  ('garment-manufacturing', 'industry', 'shirt', false, 9007, 'Garment manufacturing', 'Pembuatan pakaian', 'ஆடை உற்பத்தி'),
  ('machinery-equipment', 'industry', 'settings', false, 9008, 'Machinery and equipment', 'Jentera dan peralatan', 'இயந்திரங்கள் மற்றும் உபகரணங்கள்'),
  ('recycling-waste', 'industry', 'leaf', false, 9009, 'Recycling and waste management', 'Kitar semula dan pengurusan sisa', 'மறுசுழற்சி மற்றும் கழிவு மேலாண்மை'),
  ('agriculture', 'agriculture-fisheries', 'leaf', false, 10001, 'Agriculture', 'Pertanian', 'விவசாயம்'),
  ('crop-farming', 'agriculture-fisheries', 'leaf', false, 10002, 'Crop farming', 'Penanaman tanaman', 'பயிர் சாகுபடி'),
  ('plantation', 'agriculture-fisheries', 'leaf', false, 10003, 'Plantation (oil palm, rubber)', 'Perladangan (kelapa sawit, getah)', 'தோட்டத் தொழில் (செம்பனை, ரப்பர்)'),
  ('livestock-poultry', 'agriculture-fisheries', 'leaf', false, 10004, 'Livestock and poultry', 'Ternakan dan ayam itik', 'கால்நடை மற்றும் கோழி வளர்ப்பு'),
  ('fisheries-aquaculture', 'agriculture-fisheries', 'leaf', false, 10005, 'Fisheries and aquaculture', 'Perikanan dan akuakultur', 'மீன்பிடி மற்றும் மீன் வளர்ப்பு'),
  ('plant-nursery', 'agriculture-fisheries', 'leaf', false, 10006, 'Plant nursery', 'Tapak semaian', 'தாவர நாற்றங்கால்'),
  ('farm-supplies', 'agriculture-fisheries', 'box', false, 10007, 'Farm supplies and fertiliser', 'Bekalan ladang dan baja', 'பண்ணைப் பொருட்கள் மற்றும் உரம்'),
  ('transport-logistics', 'transport-automotive', 'truck', false, 11001, 'Transport and logistics', 'Pengangkutan dan logistik', 'போக்குவரத்து மற்றும் விநியோகம்'),
  ('courier-delivery', 'transport-automotive', 'box', false, 11002, 'Courier and delivery', 'Kurier dan penghantaran', 'கூரியர் மற்றும் விநியோகம்'),
  ('lorry-haulage', 'transport-automotive', 'truck', false, 11003, 'Lorry and haulage', 'Lori dan pengangkutan barang', 'லாரி மற்றும் சரக்குப் போக்குவரத்து'),
  ('moving-services', 'transport-automotive', 'truck', false, 11004, 'Moving services', 'Perkhidmatan pindah rumah', 'இடமாற்றச் சேவைகள்'),
  ('car-workshop', 'transport-automotive', 'car', false, 11005, 'Car workshop and repair', 'Bengkel dan pembaikan kereta', 'வாகனப் பட்டறை மற்றும் பழுதுபார்ப்பு'),
  ('vehicle-sales', 'transport-automotive', 'car', false, 11006, 'Car and motorcycle sales', 'Jualan kereta dan motosikal', 'கார் மற்றும் மோட்டார் சைக்கிள் விற்பனை'),
  ('car-rental', 'transport-automotive', 'car', false, 11007, 'Car rental', 'Sewa kereta', 'கார் வாடகை'),
  ('taxi-e-hailing', 'transport-automotive', 'car', false, 11008, 'Taxi and e-hailing', 'Teksi dan e-hailing', 'டாக்ஸி மற்றும் இ-ஹெய்லிங்'),
  ('auto-parts', 'transport-automotive', 'settings', false, 11009, 'Spare parts and accessories', 'Alat ganti dan aksesori', 'உதிரி பாகங்கள் மற்றும் துணைப் பொருட்கள்'),
  ('events-hospitality', 'events-travel', 'calendar', false, 12001, 'Events and hospitality', 'Acara dan layanan tetamu', 'நிகழ்வுகள் மற்றும் விருந்தோம்பல்'),
  ('event-planning', 'events-travel', 'calendar', false, 12002, 'Event planning', 'Perancangan acara', 'நிகழ்ச்சி ஏற்பாடு'),
  ('wedding-services', 'events-travel', 'heart', false, 12003, 'Wedding services', 'Perkhidmatan perkahwinan', 'திருமணச் சேவைகள்'),
  ('decoration-florist', 'events-travel', 'star', false, 12004, 'Decoration, flowers and garlands', 'Hiasan, bunga dan kalungan', 'அலங்காரம், பூக்கள் மற்றும் மாலைகள்'),
  ('sound-lighting-stage', 'events-travel', 'settings', false, 12005, 'Sound, lighting and stage', 'Bunyi, pencahayaan dan pentas', 'ஒலி, ஒளி மற்றும் மேடை'),
  ('travel-tours', 'events-travel', 'globe', false, 12006, 'Travel agency and tours', 'Agensi pelancongan dan pakej', 'பயண முகவர் மற்றும் சுற்றுலா'),
  ('hotels-homestays', 'events-travel', 'home', false, 12007, 'Hotels and homestays', 'Hotel dan inap desa', 'தங்கும் விடுதிகள் மற்றும் ஹோம்ஸ்டே'),
  ('laundry', 'personal-community', 'shirt', false, 13001, 'Laundry and dry cleaning', 'Dobi dan cucian kering', 'சலவை மற்றும் உலர் சலவை'),
  ('pet-care', 'personal-community', 'heart', false, 13002, 'Pet care and supplies', 'Penjagaan dan bekalan haiwan peliharaan', 'செல்லப்பிராணி பராமரிப்பு மற்றும் பொருட்கள்'),
  ('elderly-home-care', 'personal-community', 'users', false, 13003, 'Elderly and home care', 'Penjagaan warga emas dan di rumah', 'முதியோர் மற்றும் வீட்டுப் பராமரிப்பு'),
  ('religious-ceremonial-services', 'personal-community', 'star', false, 13004, 'Religious and ceremonial services', 'Perkhidmatan keagamaan dan upacara', 'சமய மற்றும் சடங்குச் சேவைகள்'),
  ('funeral-services', 'personal-community', 'flag', false, 13005, 'Funeral services', 'Perkhidmatan pengebumian', 'இறுதிச் சடங்குச் சேவைகள்'),
  ('community-nonprofit', 'personal-community', 'users', false, 13006, 'Community and non-profit organisations', 'Pertubuhan komuniti dan bukan untung', 'சமூக மற்றும் இலாப நோக்கற்ற அமைப்புகள்'),
  ('other', 'other', 'grid', false, 90001, 'Other', 'Lain-lain', 'மற்றவை')
on conflict (slug) do update set group_slug = excluded.group_slug, icon = excluded.icon,
  halal_applicable = excluded.halal_applicable, sort = excluded.sort, name_ms = excluded.name_ms;
-- Any category not in the list above (none expected) still gets a group.
update public.business_categories set group_slug = 'other' where group_slug is null;

alter table public.business_categories alter column group_slug set not null;
create index business_categories_group on public.business_categories (group_slug, sort);

------------------------------------------------------------------------------------------------
-- 2. Up to three categories per business
------------------------------------------------------------------------------------------------
create table public.business_profile_categories (
  org_id uuid not null references public.business_profiles (org_id) on delete cascade,
  category_id uuid not null references public.business_categories (id),
  position smallint not null check (position between 1 and 3),
  -- Keyed by position, not by (org_id, category_id): a key on both foreign keys would make the API read this table as a second
  -- relationship between a business and a category, and "business_categories(slug)" (used by the live app) would become ambiguous.
  primary key (org_id, position),
  unique (org_id, category_id)
);
create index business_profile_categories_category on public.business_profile_categories (category_id);

-- Every existing assignment becomes the primary (position 1).
insert into public.business_profile_categories (org_id, category_id, position)
select bp.org_id, bp.category_id, 1 from public.business_profiles bp
on conflict do nothing;

-- The primary category lives in business_profiles.category_id; position 1 always mirrors it, whichever code path wrote it.
create function private.sync_primary_category()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.business_profile_categories
  where org_id = new.org_id and (position = 1 or category_id = new.category_id);
  insert into public.business_profile_categories (org_id, category_id, position) values (new.org_id, new.category_id, 1);
  return null;
end;
$$;
create trigger business_profiles_primary_category after insert or update of category_id on public.business_profiles
  for each row execute function private.sync_primary_category();

-- The published snapshot of the categories (written only when a reviewed draft is applied).
create table public.business_listing_categories (
  org_id uuid not null references public.business_listings (org_id) on delete cascade,
  category_id uuid not null references public.business_categories (id),
  position smallint not null check (position between 1 and 3),
  -- Keyed by position, not by (org_id, category_id): a key on both foreign keys would make the API read this table as a second
  -- relationship between a business and a category, and "business_categories(slug)" (used by the live app) would become ambiguous.
  primary key (org_id, position),
  unique (org_id, category_id)
);
create index business_listing_categories_category on public.business_listing_categories (category_id);

insert into public.business_listing_categories (org_id, category_id, position)
select l.org_id, l.live_category_id, 1 from public.business_listings l where l.live_category_id is not null
on conflict do nothing;

------------------------------------------------------------------------------------------------
-- 3. Country and 4. halal declaration
------------------------------------------------------------------------------------------------
-- ISO 3166-1 alpha-2 officially assigned codes (249). Names are not stored: the app shows them with Intl.DisplayNames (CLDR).
create function private.valid_country(p_code text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_code is not null and p_code = any (array[
    'AD','AE','AF','AG','AI','AL','AM','AO','AQ','AR','AS','AT','AU','AW','AX','AZ','BA','BB','BD','BE','BF','BG','BH','BI','BJ','BL',
    'BM','BN','BO','BQ','BR','BS','BT','BV','BW','BY','BZ','CA','CC','CD','CF','CG','CH','CI','CK','CL','CM','CN','CO','CR','CU','CV',
    'CW','CX','CY','CZ','DE','DJ','DK','DM','DO','DZ','EC','EE','EG','EH','ER','ES','ET','FI','FJ','FK','FM','FO','FR','GA','GB','GD',
    'GE','GF','GG','GH','GI','GL','GM','GN','GP','GQ','GR','GS','GT','GU','GW','GY','HK','HM','HN','HR','HT','HU','ID','IE','IL','IM',
    'IN','IO','IQ','IR','IS','IT','JE','JM','JO','JP','KE','KG','KH','KI','KM','KN','KP','KR','KW','KY','KZ','LA','LB','LC','LI','LK',
    'LR','LS','LT','LU','LV','LY','MA','MC','MD','ME','MF','MG','MH','MK','ML','MM','MN','MO','MP','MQ','MR','MS','MT','MU','MV','MW',
    'MX','MY','MZ','NA','NC','NE','NF','NG','NI','NL','NO','NP','NR','NU','NZ','OM','PA','PE','PF','PG','PH','PK','PL','PM','PN','PR',
    'PS','PT','PW','PY','QA','RE','RO','RS','RU','RW','SA','SB','SC','SD','SE','SG','SH','SI','SJ','SK','SL','SM','SN','SO','SR','SS',
    'ST','SV','SX','SY','SZ','TC','TD','TF','TG','TH','TJ','TK','TL','TM','TN','TO','TR','TT','TV','TW','TZ','UA','UG','UM','US','UY',
    'UZ','VA','VC','VE','VG','VI','VN','VU','WF','WS','YE','YT','ZA','ZM','ZW']::text[])
$$;

alter table public.business_profiles
  add column country text not null default 'MY' check (country ~ '^[A-Z]{2}$'),
  add column region text check (char_length(region) between 1 and 80),
  add column incorporation_country text check (incorporation_country ~ '^[A-Z]{2}$'),
  add column halal_status text not null default 'not_provided'
    check (halal_status in ('certified_declared', 'self_declared_suitable', 'not_halal', 'not_provided')),
  add column halal_issuer text check (char_length(halal_issuer) between 2 and 120),
  add column halal_cert_ref text check (char_length(halal_cert_ref) between 1 and 60),
  add column halal_expiry date,
  add constraint business_profiles_state_is_malaysian check (country = 'MY' or state is null),
  add constraint business_profiles_region_outside_my check (country <> 'MY' or region is null),
  add constraint business_profiles_halal_details check (halal_status = 'certified_declared'
    or (halal_issuer is null and halal_cert_ref is null and halal_expiry is null));

alter table public.business_listings
  add column live_country text not null default 'MY' check (live_country ~ '^[A-Z]{2}$'),
  add column live_region text check (char_length(live_region) between 1 and 80),
  add column live_halal_status text not null default 'not_provided'
    check (live_halal_status in ('certified_declared', 'self_declared_suitable', 'not_halal', 'not_provided')),
  add column live_halal_issuer text check (char_length(live_halal_issuer) between 2 and 120),
  add column live_halal_cert_ref text check (char_length(live_halal_cert_ref) between 1 and 60),
  add column live_halal_expiry date,
  add constraint business_listings_halal_details check (live_halal_status = 'certified_declared'
    or (live_halal_issuer is null and live_halal_cert_ref is null and live_halal_expiry is null));
create index business_listings_country on public.business_listings (live_country, live_status);

------------------------------------------------------------------------------------------------
-- RLS and grants
------------------------------------------------------------------------------------------------
alter table public.business_category_groups enable row level security;
alter table public.business_profile_categories enable row level security;
alter table public.business_listing_categories enable row level security;

create policy business_category_groups_select on public.business_category_groups for select to authenticated using (true);
-- Same visibility as the business profile itself (members and verification reviewers), by delegating to its policy.
create policy business_profile_categories_select on public.business_profile_categories for select to authenticated
  using (exists (select 1 from public.business_profiles bp where bp.org_id = business_profile_categories.org_id));

-- Members see the published copy of their own business.
create policy business_listing_categories_select on public.business_listing_categories for select to authenticated
  using (private.is_member(org_id));

revoke all on public.business_category_groups, public.business_profile_categories, public.business_listing_categories
  from public, anon, authenticated;
grant select on public.business_category_groups, public.business_profile_categories, public.business_listing_categories to authenticated;
-- Everyone else reads the published categories through search_listings / get_listing.

------------------------------------------------------------------------------------------------
-- Owner write path: save_business_profile (re-declared; new keys are optional)
--   category_slugs: ["primary", "second", "third"] (1-3, distinct, active). category_slug alone still sets the primary.
--   country, region, incorporation_country, halal_status, halal_issuer, halal_cert_ref, halal_expiry.
------------------------------------------------------------------------------------------------
create or replace function public.save_business_profile(p_org uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_type public.org_type;
  v_cur public.business_profiles;
  v_pri public.business_private;
  v_name text;
  v_cat uuid;
  v_extras uuid[];
  v_all uuid[];
  v_slug text;
  v_desc text;
  v_reg public.registration_status;
  v_ssm text;
  v_btype text;
  v_state text;
  v_district text;
  v_country text;
  v_region text;
  v_inc text;
  v_halal text;
  v_h_issuer text;
  v_h_ref text;
  v_h_exp date;
  v_addr text;
  v_post text;
  v_phone text;
  v_email text;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_permission(p_org, 'business:edit') then perform private.raise_error('forbidden'); end if;
  select o.type into v_type from public.organisations o where o.id = p_org;
  if v_type is distinct from 'business' then perform private.raise_error('invalid', 'org_not_business'); end if;
  perform private.require_consent();
  perform private.check_rate_limit('bizprofile:' || v_user, 60, interval '1 hour');
  if p_data is null or jsonb_typeof(p_data) <> 'object' then perform private.raise_error('invalid', 'invalid_data'); end if;

  select * into v_cur from public.business_profiles where org_id = p_org;
  select * into v_pri from public.business_private where org_id = p_org;

  v_name := case when p_data ? 'business_name' then btrim(p_data ->> 'business_name') else v_cur.business_name end;
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 160 or v_name ~ '[[:cntrl:]]' then
    perform private.raise_error('invalid', 'invalid_name');
  end if;

  -- Categories: an ordered list (first = primary) or, as before, only the primary.
  if p_data ? 'category_slugs' then
    if jsonb_typeof(p_data -> 'category_slugs') <> 'array' then perform private.raise_error('invalid', 'invalid_category'); end if;
    if jsonb_array_length(p_data -> 'category_slugs') < 1 then perform private.raise_error('invalid', 'category_required'); end if;
    if jsonb_array_length(p_data -> 'category_slugs') > 3 then perform private.raise_error('invalid', 'too_many_categories'); end if;
    v_extras := '{}';
    for v_slug in select x from jsonb_array_elements_text(p_data -> 'category_slugs') x loop
      select c.id into v_cat from public.business_categories c where c.slug = v_slug and c.active;
      if v_cat is null then perform private.raise_error('invalid', 'invalid_category'); end if;
      if v_cat = any (v_extras) then perform private.raise_error('invalid', 'invalid_category'); end if;
      v_extras := v_extras || v_cat;
      v_cat := null;
    end loop;
    v_cat := v_extras[1];
    v_extras := v_extras[2:];
  elsif p_data ? 'category_slug' then
    select c.id into v_cat from public.business_categories c where c.slug = p_data ->> 'category_slug' and c.active;
    if v_cat is null then perform private.raise_error('invalid', 'invalid_category'); end if;
  else
    v_cat := v_cur.category_id;
    if v_cat is null then perform private.raise_error('invalid', 'category_required'); end if;
  end if;
  if v_extras is null then
    -- Keep the other categories already chosen (the primary is never duplicated).
    select coalesce(array_agg(pc.category_id order by pc.position), '{}') into v_extras
    from public.business_profile_categories pc where pc.org_id = p_org and pc.position > 1 and pc.category_id <> v_cat;
  end if;
  v_all := array[v_cat] || v_extras;

  v_desc := case when p_data ? 'description' then nullif(btrim(p_data ->> 'description'), '') else v_cur.description end;
  if v_desc is not null and (char_length(v_desc) > 1000 or v_desc ~ '[\x01-\x08\x0b\x0c\x0e-\x1f]') then
    perform private.raise_error('invalid', 'invalid_description');
  end if;

  v_reg := coalesce(v_cur.registration_status, 'unregistered');
  if p_data ? 'registration_status' then
    if p_data ->> 'registration_status' not in ('registered', 'unregistered') then
      perform private.raise_error('invalid', 'invalid_registration_status');
    end if;
    v_reg := (p_data ->> 'registration_status')::public.registration_status;
  end if;

  v_ssm := case when p_data ? 'ssm_number'
    then upper(nullif(regexp_replace(coalesce(p_data ->> 'ssm_number', ''), '\s', '', 'g'), '')) else v_cur.ssm_number end;
  v_btype := case when p_data ? 'business_type' then nullif(btrim(p_data ->> 'business_type'), '') else v_cur.business_type end;
  if v_reg = 'unregistered' then
    v_ssm := null;
    v_btype := null;
  else
    if v_ssm is not null and v_ssm !~ '^([0-9]{12}|[0-9]{6,7}-?[A-Z])$' then perform private.raise_error('invalid', 'invalid_ssm'); end if;
    if v_btype is not null and v_btype not in ('sole_proprietorship', 'partnership', 'sdn_bhd', 'llp', 'other') then
      perform private.raise_error('invalid', 'invalid_business_type');
    end if;
  end if;

  -- Operating country (default Malaysia). State is a Malaysian state or territory; elsewhere a free region text.
  v_country := case when p_data ? 'country' then upper(nullif(btrim(p_data ->> 'country'), '')) else coalesce(v_cur.country, 'MY') end;
  if v_country is null then v_country := 'MY'; end if;
  if not private.valid_country(v_country) then perform private.raise_error('invalid', 'invalid_country'); end if;
  v_inc := case when p_data ? 'incorporation_country' then upper(nullif(btrim(p_data ->> 'incorporation_country'), '')) else v_cur.incorporation_country end;
  if v_inc is not null and not private.valid_country(v_inc) then perform private.raise_error('invalid', 'invalid_country'); end if;

  v_state := case when p_data ? 'state' then nullif(btrim(p_data ->> 'state'), '') else v_cur.state end;
  v_region := case when p_data ? 'region' then private.clean_text(p_data ->> 'region', 1, 80, 'invalid_region') else v_cur.region end;
  if v_country = 'MY' then
    v_region := null;
    if v_state is not null and not private.valid_state(v_state) then perform private.raise_error('invalid', 'invalid_state'); end if;
  else
    v_state := null;
  end if;
  v_district := case when p_data ? 'district' then nullif(btrim(p_data ->> 'district'), '') else v_cur.district end;
  if v_district is not null and (char_length(v_district) > 80 or v_district ~ '[[:cntrl:]]') then
    perform private.raise_error('invalid', 'invalid_district');
  end if;

  -- Halal declaration: the business's own statement, only for food-related categories.
  v_halal := case when p_data ? 'halal_status' then coalesce(nullif(btrim(p_data ->> 'halal_status'), ''), 'not_provided')
                  else coalesce(v_cur.halal_status, 'not_provided') end;
  if v_halal not in ('certified_declared', 'self_declared_suitable', 'not_halal', 'not_provided') then
    perform private.raise_error('invalid', 'invalid_halal');
  end if;
  v_h_issuer := case when p_data ? 'halal_issuer' then private.clean_text(p_data ->> 'halal_issuer', 2, 120, 'invalid_halal_issuer') else v_cur.halal_issuer end;
  v_h_ref := case when p_data ? 'halal_cert_ref' then private.clean_text(p_data ->> 'halal_cert_ref', 1, 60, 'invalid_halal_ref') else v_cur.halal_cert_ref end;
  if p_data ? 'halal_expiry' then
    if nullif(btrim(coalesce(p_data ->> 'halal_expiry', '')), '') is null then
      v_h_exp := null;
    else
      if (p_data ->> 'halal_expiry') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then perform private.raise_error('invalid', 'invalid_halal_expiry'); end if;
      begin
        v_h_exp := (p_data ->> 'halal_expiry')::date;
      exception when invalid_datetime_format or datetime_field_overflow then
        perform private.raise_error('invalid', 'invalid_halal_expiry');
      end;
      if v_h_exp < current_date then perform private.raise_error('invalid', 'invalid_halal_expiry'); end if;
    end if;
  else
    v_h_exp := v_cur.halal_expiry;
  end if;
  if not exists (select 1 from public.business_categories c where c.id = any (v_all) and c.halal_applicable) then
    v_halal := 'not_provided';
  end if;
  if v_halal <> 'certified_declared' then
    v_h_issuer := null;
    v_h_ref := null;
    v_h_exp := null;
  end if;

  v_addr := case when p_data ? 'address_line' then nullif(btrim(p_data ->> 'address_line'), '') else v_pri.address_line end;
  if v_addr is not null and (char_length(v_addr) > 200 or v_addr ~ '[[:cntrl:]]') then perform private.raise_error('invalid', 'invalid_address'); end if;
  v_post := case when p_data ? 'postcode' then nullif(btrim(p_data ->> 'postcode'), '') else v_pri.postcode end;
  if v_post is not null and v_post !~ '^[0-9]{5}$' then perform private.raise_error('invalid', 'invalid_postcode'); end if;
  v_phone := case when p_data ? 'contact_phone' then nullif(btrim(p_data ->> 'contact_phone'), '') else v_pri.contact_phone end;
  if v_phone is not null and v_phone !~ '^\+?[0-9 ()-]{7,20}$' then perform private.raise_error('invalid', 'invalid_phone'); end if;
  v_email := case when p_data ? 'contact_email' then lower(nullif(btrim(p_data ->> 'contact_email'), '')) else v_pri.contact_email end;
  if not private.valid_email(v_email) then perform private.raise_error('invalid', 'invalid_email'); end if;

  insert into public.business_profiles (org_id, business_name, category_id, description, registration_status, ssm_number,
    business_type, state, district, country, region, incorporation_country, halal_status, halal_issuer, halal_cert_ref, halal_expiry, updated_by)
  values (p_org, v_name, v_cat, v_desc, v_reg, v_ssm, v_btype, v_state, v_district, v_country, v_region, v_inc, v_halal, v_h_issuer, v_h_ref, v_h_exp, v_user)
  on conflict (org_id) do update set business_name = excluded.business_name, category_id = excluded.category_id,
    description = excluded.description, registration_status = excluded.registration_status, ssm_number = excluded.ssm_number,
    business_type = excluded.business_type, state = excluded.state, district = excluded.district,
    country = excluded.country, region = excluded.region, incorporation_country = excluded.incorporation_country,
    halal_status = excluded.halal_status, halal_issuer = excluded.halal_issuer, halal_cert_ref = excluded.halal_cert_ref,
    halal_expiry = excluded.halal_expiry, updated_at = now(), updated_by = excluded.updated_by;

  -- Withdrawing or weakening a declaration takes effect on the public page at once; a new or stronger claim waits for review.
  update public.business_listings set live_halal_status = v_halal, live_halal_issuer = null, live_halal_cert_ref = null, live_halal_expiry = null
  where org_id = p_org and live_halal_status <> 'not_provided' and live_halal_status <> v_halal
    and (v_halal in ('not_provided', 'not_halal') or (v_halal = 'self_declared_suitable' and live_halal_status = 'certified_declared'));

  -- Position 1 was written by the trigger; the other categories follow in the given order.
  delete from public.business_profile_categories where org_id = p_org and position > 1;
  insert into public.business_profile_categories (org_id, category_id, position)
  select p_org, e.id, (e.n + 1)::smallint from unnest(v_extras) with ordinality e(id, n);

  insert into public.business_private (org_id, address_line, postcode, contact_phone, contact_email)
  values (p_org, v_addr, v_post, v_phone, v_email)
  on conflict (org_id) do update set address_line = excluded.address_line, postcode = excluded.postcode,
    contact_phone = excluded.contact_phone, contact_email = excluded.contact_email, updated_at = now();

  perform private.mark_stale_claims(p_org, v_user);
  perform private.write_audit('business.profile_saved', p_org, 'business_profile', p_org::text, '{}'::jsonb);
end;
$$;

------------------------------------------------------------------------------------------------
-- Review path: the submitted snapshot carries the categories, country and halal declaration; approval publishes them.
------------------------------------------------------------------------------------------------
create or replace function public.submit_listing(p_org uuid, p_expected_version integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  l public.business_listings;
  bp public.business_profiles;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_permission(p_org, 'listing:publish') then perform private.raise_error('forbidden'); end if;
  perform private.require_consent();
  perform private.check_rate_limit('listing_submit:' || v_user, 20, interval '1 hour');
  select * into l from public.business_listings where org_id = p_org for update;
  if l.org_id is null then perform private.raise_error('not_found'); end if;
  if l.review_status = 'pending_review' then return; end if; -- retry-safe
  if l.review_status = 'approved' then perform private.raise_error('conflict', 'nothing_to_submit'); end if;
  if p_expected_version is distinct from l.draft_version then perform private.raise_error('conflict', 'stale_version'); end if;
  perform private.assert_listing_complete(l.draft);
  select * into bp from public.business_profiles where org_id = p_org;
  if bp.org_id is null or (bp.country = 'MY' and bp.state is null) or (bp.country <> 'MY' and bp.region is null) then
    perform private.raise_error('invalid', 'listing_incomplete');
  end if;

  update public.business_listings
  set draft = l.draft || jsonb_build_object('profile', jsonb_build_object('business_name', bp.business_name,
        'category_id', bp.category_id, 'state', bp.state, 'district', bp.district,
        'category_ids', coalesce((select jsonb_agg(pc.category_id order by pc.position) from public.business_profile_categories pc
                                  where pc.org_id = p_org), jsonb_build_array(bp.category_id)),
        'country', bp.country, 'region', bp.region,
        'halal', jsonb_build_object('status', bp.halal_status, 'issuer', bp.halal_issuer, 'cert_ref', bp.halal_cert_ref,
                                    'expiry', bp.halal_expiry))),
      review_status = 'pending_review', submitted_at = now(), submitted_by = v_user, review_reason = null, updated_at = now()
  where org_id = p_org;
  perform private.add_listing_event(p_org, v_user, 'submitted', jsonb_build_object('draft_version', l.draft_version));
  perform private.write_audit('listing.submitted', p_org, 'business_listing', p_org::text, jsonb_build_object('draft_version', l.draft_version));
end;
$$;

create or replace function private.apply_draft(p_org uuid, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.business_listings;
  v_prof jsonb;
  v_count integer;
  v_halal jsonb;
  v_status text;
  v_country text;
begin
  select * into l from public.business_listings where org_id = p_org for update;
  v_prof := l.draft -> 'profile';
  if v_prof is null then perform private.raise_error('invalid', 'listing_incomplete'); end if;
  perform private.assert_listing_complete(l.draft);

  delete from public.business_services where org_id = p_org;
  insert into public.business_services (org_id, category_id, name, description, nationwide, areas, min_order_qty, min_order_unit,
    lead_time_days, capacity_note, sort)
  select p_org, c.id, s.value ->> 'name', s.value ->> 'description', (s.value ->> 'nationwide')::boolean,
    coalesce((select array_agg(a) from jsonb_array_elements_text(s.value -> 'areas') a), '{}'::text[]),
    (s.value ->> 'min_order_qty')::numeric, s.value ->> 'min_order_unit', (s.value ->> 'lead_time_days')::integer,
    s.value ->> 'capacity_note', (s.ordinality)::integer
  from jsonb_array_elements(l.draft -> 'services') with ordinality s
  join public.business_categories c on c.slug = s.value ->> 'category_slug' and c.active;
  get diagnostics v_count = row_count;
  if v_count <> jsonb_array_length(l.draft -> 'services') then perform private.raise_error('invalid', 'listing_incomplete'); end if;

  delete from public.business_portfolio where org_id = p_org;
  insert into public.business_portfolio (org_id, title, description, category_id, project_date, sort)
  select p_org, s.value ->> 'title', s.value ->> 'description',
    (select bc.id from public.business_categories bc where bc.slug = s.value ->> 'category_slug'),
    (s.value ->> 'project_date')::date, (s.ordinality)::integer
  from jsonb_array_elements(coalesce(l.draft -> 'portfolio', '[]'::jsonb)) with ordinality s;

  -- Published categories: the submitted list (snapshots from before this migration hold only the primary).
  delete from public.business_listing_categories where org_id = p_org;
  insert into public.business_listing_categories (org_id, category_id, position)
  select p_org, c.id, x.n::smallint
  from jsonb_array_elements_text(coalesce(v_prof -> 'category_ids', jsonb_build_array(v_prof ->> 'category_id'))) with ordinality x(id, n)
  join public.business_categories c on c.id = x.id::uuid
  where x.n <= 3;

  -- A halal declaration is published only when a published category is food-related.
  v_halal := coalesce(v_prof -> 'halal', '{}'::jsonb);
  v_status := coalesce(v_halal ->> 'status', 'not_provided');
  if v_status not in ('certified_declared', 'self_declared_suitable', 'not_halal')
     or not exists (select 1 from public.business_listing_categories lc join public.business_categories c on c.id = lc.category_id
                    where lc.org_id = p_org and c.halal_applicable) then
    v_status := 'not_provided';
  end if;
  v_country := coalesce(v_prof ->> 'country', 'MY');

  update public.business_listings set
    slug = coalesce(slug, private.make_slug(v_prof ->> 'business_name')),
    live_name = v_prof ->> 'business_name',
    live_category_id = (v_prof ->> 'category_id')::uuid,
    live_state = case when v_country = 'MY' then v_prof ->> 'state' end,
    live_district = v_prof ->> 'district',
    live_country = v_country,
    live_region = case when v_country <> 'MY' then v_prof ->> 'region' end,
    live_halal_status = v_status,
    live_halal_issuer = case when v_status = 'certified_declared' then v_halal ->> 'issuer' end,
    live_halal_cert_ref = case when v_status = 'certified_declared' then v_halal ->> 'cert_ref' end,
    live_halal_expiry = case when v_status = 'certified_declared' then (v_halal ->> 'expiry')::date end,
    live_headline = l.draft ->> 'headline',
    live_description = l.draft ->> 'description',
    live_show_phone = coalesce((l.draft ->> 'show_phone')::boolean, false),
    live_show_email = coalesce((l.draft ->> 'show_email')::boolean, false),
    live_phone = case when coalesce((l.draft ->> 'show_phone')::boolean, false) then l.draft ->> 'public_phone' end,
    live_email = case when coalesce((l.draft ->> 'show_email')::boolean, false) then l.draft ->> 'public_email' end,
    live_links = coalesce(l.draft -> 'links', '{}'::jsonb),
    live_hours = l.draft ->> 'hours',
    live_version = live_version + 1,
    live_status = case when live_status = 'suspended' then 'suspended'::public.listing_live_status else 'published'::public.listing_live_status end,
    published_at = coalesce(published_at, now()),
    updated_at = now()
  where org_id = p_org;
end;
$$;

------------------------------------------------------------------------------------------------
-- Public read path
------------------------------------------------------------------------------------------------
create function private.category_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('slug', c.slug, 'name_en', c.name_en, 'name_ms', c.name_ms, 'name_ta', c.name_ta, 'icon', c.icon,
    'group_slug', c.group_slug, 'halal_applicable', c.halal_applicable)
  from public.business_categories c where c.id = p_id
$$;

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
    'country', l.live_country, 'region', l.live_region,
    'state', l.live_state, 'district', l.live_district, 'headline', l.live_headline,
    'halal', v_halal,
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
        'category_slug', sc.slug, 'nationwide', s.nationwide, 'areas', s.areas, 'min_order_qty', s.min_order_qty,
        'min_order_unit', s.min_order_unit, 'lead_time_days', s.lead_time_days, 'capacity_note', s.capacity_note) order by s.sort)
      from public.business_services s join public.business_categories sc on sc.id = s.category_id where s.org_id = p_org), '[]'::jsonb),
    'portfolio', coalesce((select jsonb_agg(jsonb_build_object('title', p.title, 'description', p.description,
        'category_slug', pc.slug, 'category', case when pc.id is not null then private.category_json(pc.id) end,
        'project_date', p.project_date) order by p.sort)
      from public.business_portfolio p left join public.business_categories pc on pc.id = p.category_id
      where p.org_id = p_org), '[]'::jsonb));
end;
$$;

drop function public.search_listings(text, text, text, integer, integer);

-- Directory search. All filters are optional and combine with AND:
--   p_q: case-insensitive partial match on name, headline, description, service names, category labels (en/ms/ta) and the
--        names of live products and services; p_categories (and the older single p_category): any of these categories, as a
--        published category or a service category; p_country: operating country (null = all); p_state: Malaysian state, only
--        with Malaysia or no country; p_halal: 'suitable' (declares certification or suitability) or 'certified' (declares a
--        certificate that has not passed its expiry), only for businesses with a food-related published category.
create function public.search_listings(p_q text default null, p_category text default null, p_state text default null,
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
  if p_halal is not null and p_halal not in ('suitable', 'certified') then perform private.raise_error('invalid', 'invalid_halal'); end if;
  select array_agg(distinct x) into v_cats
  from unnest(coalesce(p_categories, '{}'::text[]) || case when p_category is not null then array[p_category] else '{}'::text[] end) x;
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
                      where s.org_id = l.org_id and sc.slug = any (v_cats)))
      and (p_state is null or (l.live_country = 'MY' and (l.live_state = p_state
           or exists (select 1 from public.business_services s where s.org_id = l.org_id and (s.nationwide or p_state = any (s.areas))))))
      and (p_halal is null
           or (exists (select 1 from public.business_listing_categories lc join public.business_categories c on c.id = lc.category_id
                       where lc.org_id = l.org_id and c.halal_applicable)
               and ((p_halal = 'suitable' and (l.live_halal_status = 'self_declared_suitable'
                      or (l.live_halal_status = 'certified_declared' and (l.live_halal_expiry is null or l.live_halal_expiry >= current_date))))
                    or (p_halal = 'certified' and l.live_halal_status = 'certified_declared'
                        and (l.live_halal_expiry is null or l.live_halal_expiry >= current_date)))))
      and (v_q is null or l.live_name ilike v_pat or l.live_headline ilike v_pat or l.live_description ilike v_pat
           or exists (select 1 from public.business_services s where s.org_id = l.org_id and (s.name ilike v_pat or s.description ilike v_pat))
           or exists (select 1 from public.business_listing_categories lc join public.business_categories c on c.id = lc.category_id
                      where lc.org_id = l.org_id and (c.name_en ilike v_pat or c.name_ms ilike v_pat or c.name_ta ilike v_pat))
           or exists (select 1 from public.biz_products p where p.org_id = l.org_id and p.status = 'live'
                      and (p.name ilike v_pat or p.description ilike v_pat)))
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

revoke all on function private.sync_primary_category(), private.valid_country(text), private.category_json(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.search_listings(text, text, text, integer, integer, text[], text, text) from public, anon, authenticated;
grant execute on function public.search_listings(text, text, text, integer, integer, text[], text, text) to anon, authenticated;

------------------------------------------------------------------------------------------------
-- Request matching: a business outside Malaysia is matched to a Malaysian state only when it lists that state.
-- (Both functions are otherwise unchanged; create or replace keeps their grants.)
------------------------------------------------------------------------------------------------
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
    select s.org_id, (s.nationwide and l.live_country = 'MY') as nationwide, (r.target_state = any (s.areas)) as in_area, s.min_order_qty, s.min_order_unit,
           s.lead_time_days, l.published_at
    from public.business_services s
    join public.business_listings l on l.org_id = s.org_id and l.live_status = 'published' and l.accepting_requests
    join public.organisations o on o.id = s.org_id and o.status = 'active' and o.type = 'business'
    where s.category_id = r.category_id
      and s.org_id <> r.buyer_org_id
      and ((s.nationwide and l.live_country = 'MY') or r.target_state = any (s.areas) or (p_broaden and l.live_country = 'MY'))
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
      case when b.nationwide then 'serves_nationwide' when b.in_area then 'serves_state' end,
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
      and ((s.nationwide and l.live_country = 'MY') or r.target_state = any (s.areas))
      and not (s.min_order_qty is not null and r.quantity is not null and r.unit is not null
               and lower(s.min_order_unit) = lower(r.unit) and r.quantity < s.min_order_qty)
  );
$$;
