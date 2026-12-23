// What the marketplace seed adds to the fictional demo businesses made by scripts/demo-seed.mjs: real photographs (searched on
// Wikimedia Commons; only CC0, public domain, CC BY and CC BY-SA files are used, and every file is listed with its author and
// licence in scripts/market-seed-credits.csv), details for existing items, a few extra items that show every price state, and
// "recent work" with photos. LOCAL TEST DATA ONLY. Nothing here is committed as a public asset.
//
// q:    Commons search words for the photos of one item (the first matches that pass the size and licence filter are used).
// file: pins an exact Commons file name once a photo has been looked at and chosen.
// Items are matched by name against the demo items; anything not found is created.

export const MARKET = {
  steel: {
    banner: 'steel mill workshop', gallery: ['steel pipes stacked', 'metal cutting workshop'],
    items: {
      'Mild steel flat bar, 50 x 6 mm': { q: ['steel bars', 'steel profiles', 'steel flat bar'], set: { availability: 'available', lead: 3, delivery: 'Delivered within Klang Valley by our own lorry', specs: [['Size', '50 x 6 mm'], ['Length', '6 m'], ['Process', 'Hot-rolled'], ['Sold by', 'Weight (kg)']] } },
      'Galvanised pipe, 2 inch, 6 m': { q: ['galvanized pipe', 'steel pipes', 'pipes stacked'], set: { availability: 'available', lead: 2, specs: [['Nominal size', '2 inch'], ['Length', '6 m'], ['Finish', 'Hot-dip galvanised'], ['Use', 'Fencing, frames, scaffolding']] } },
      'Cut-to-length service': { q: ['band saw metal', 'steel cutting', 'sawing steel'], set: { availability: 'available', lead: 2, specs: [['Capacity', 'Up to 20 tonnes a week'], ['Send us', 'A cutting list with sizes and quantities']] } },
    },
  },
  machinery: {
    banner: 'machine workshop lathe', gallery: ['lathe machine', 'industrial machinery workshop'],
    items: {
      'Refurbished centre lathe, 1.5 m bed': { q: ['centre lathe', 'engine lathe machine'], set: { availability: 'limited', lead: 14, delivery: 'Collection from our workshop in Penang, or lorry delivery quoted separately', specs: [['Bed length', '1.5 m'], ['Condition', 'Inspected and re-aligned'], ['Warranty', '3 months, workshop']] } },
      'Preventive maintenance visit': { q: ['machine maintenance technician', 'industrial maintenance'], set: { availability: 'available', lead: 5, specs: [['Visit', 'One technician, one day'], ['Includes', 'Written machine check-list']] } },
    },
  },
  packaging: {
    banner: 'cardboard boxes warehouse', gallery: ['cardboard boxes', 'packaging factory'],
    // Photos kept aside (never published by this script) for the recorded seller walkthrough, which uploads them through the real form.
    spare: ['corrugated cardboard box', 'cardboard storage boxes stacked', 'packing boxes warehouse shelves', 'carton box packaging'],
    items: {
      'Mailer box, 30 x 20 x 10 cm, kraft': { q: ['cardboard box', 'shipping box', 'kraft paper packaging'], set: { availability: 'made_to_order', lead: 10, delivery: 'Delivered to Singapore and Peninsular Malaysia', specs: [['Size', '30 x 20 x 10 cm'], ['Board', 'Three-ply E-flute kraft'], ['Closure', 'Tuck-in lid'], ['Supplied', 'Flat-packed']] } },
      'Shipping carton, 5-ply, large': { q: ['corrugated cardboard cartons', 'shipping boxes stacked'], set: { availability: 'available', lead: 5, specs: [['Board', 'Five-ply, double wall'], ['Use', 'Heavy goods']] } },
      'One-colour logo printing': { q: ['flexographic printing', 'printing on cardboard'], set: { availability: 'made_to_order', lead: 7, specs: [['Print', 'One colour, flexo'], ['Artwork', 'Send PDF or AI file']] } },
    },
  },
  catering: {
    banner: 'buffet catering', gallery: ['catering buffet', 'banana leaf rice meal'],
    items: {
      'Office lunch buffet': { q: ['buffet lunch food', 'catering buffet table'], set: { availability: 'available', lead: 3, specs: [['Price is', 'Per guest'], ['Menu', 'Rice, two mains, vegetables, dessert, drink'], ['Minimum', '30 guests']] } },
      'Wedding banquet package': { q: ['wedding banquet', 'wedding reception food'], set: { availability: 'limited', lead: 21, specs: [['Includes', 'Menu tasting, set-up and service staff'], ['Capacity', 'Up to 800 guests a day']] } },
    },
    projects: [{ name: 'Corporate dinner for 300 guests', desc: 'Buffet service for a company anniversary dinner in Ipoh: set-up, service staff and clearing.', date: '2026-09', q: ['gala dinner', 'banquet hall', 'conference dinner'] }],
  },
  agro: {
    banner: 'paddy field Kedah', gallery: ['fertilizer farm', 'paddy field'],
    items: {
      'Compound fertiliser 15-15-15, 50 kg bag': { q: ['fertilizer bags', 'npk fertilizer'], set: { availability: 'available', lead: 2, delivery: 'Delivered within Kedah and Perlis', specs: [['Grade', 'NPK 15-15-15'], ['Pack', '50 kg bag'], ['Form', 'Granular']] } },
      'Knapsack sprayer, 16 litre': { q: ['knapsack sprayer', 'backpack sprayer farm'], set: { availability: 'available', lead: 1, specs: [['Capacity', '16 litres'], ['Type', 'Manual pressure'], ['Lance', 'Brass']] } },
    },
  },
  electrical: {
    banner: 'electrical wiring electrician', gallery: ['led panel light', 'electrical distribution board'],
    items: {
      'LED panel light, 600 x 600 mm, 40 W': { q: ['led lighting', 'ceiling light', 'led lamp'], set: { availability: 'available', lead: 3, specs: [['Size', '600 x 600 mm'], ['Power', '40 W'], ['Mounting', 'Recessed ceiling']] } },
      'Distribution board inspection': { q: ['electrical distribution board', 'electrician inspection'], set: { availability: 'available', lead: 7, specs: [['Report', 'Written, with recommendations']] } },
    },
  },
  printing: {
    banner: 'printing press', gallery: ['offset printing press', 'printed flyers'],
    items: {
      'A5 flyer, 128 gsm, full colour': { q: ['printed flyers leaflets', 'brochures printed'], set: { availability: 'made_to_order', lead: 4, specs: [['Size', 'A5'], ['Paper', '128 gsm art paper'], ['Print', 'Full colour, double-sided']] } },
      'Product label roll, 50 mm round': { q: ['adhesive label roll', 'sticker labels roll'], set: { availability: 'made_to_order', lead: 6, specs: [['Shape', '50 mm round'], ['Finish', 'Gloss or matte']] } },
    },
    projects: [{ name: 'Festival banners and signage', desc: 'Large-format banners and directional signs for a three-day community festival.', date: '2026-10', q: ['banner street festival', 'outdoor banner', 'festival decorations street'] }],
  },
  textiles: {
    banner: 'batik fabric market', gallery: ['batik cloth', 'songket', 'weaving loom'], featured: true,
    items: {
      'Block-printed batik cloth, 2 m': { q: ['batik cloth', 'batik fabric pattern'], set: { availability: 'available', lead: 3, delivery: 'Courier nationwide', specs: [['Length', '2 m'], ['Technique', 'Block-printed'], ['Fabric', 'Cotton'], ['Care', 'Wash cold, dry in shade']] } },
      'Hand-woven songket sampin': { q: ['songket', 'songket sampin weaving'], set: { availability: 'made_to_order', lead: 30, delivery: 'Courier nationwide, insured', specs: [['Technique', 'Hand-woven with metallic thread'], ['Use', 'Sampin, ceremonial wear'], ['Time to make', 'About four weeks']] } },
    },
    extra: [
      { kind: 'product', name: 'Hand-drawn batik scarf', desc: 'Silk-blend scarf, drawn and waxed by hand. Each piece is slightly different.', price: 8500, from: true, unit: 'piece', min: 1, q: ['batik scarf', 'batik tulis'], set: { availability: 'limited', lead: 7, delivery: 'Courier nationwide', specs: [['Size', '45 x 180 cm'], ['Fabric', 'Silk blend'], ['Technique', 'Batik tulis (hand-drawn)']] } },
    ],
    projects: [{ name: 'Batik uniforms for a school fair', desc: 'Sixty matching batik shirts printed and sewn in two weeks for a school cultural fair.', date: '2026-08', q: ['batik shirt', 'batik uniform'] }],
  },
  logistics: {
    banner: 'lorry truck highway Malaysia', gallery: ['lorry truck', 'warehouse pallets'],
    items: {
      '3-tonne lorry, Klang Valley, per day': { q: ['3 tonne lorry', 'lorry truck cargo'], set: { availability: 'available', lead: 1, specs: [['Capacity', '3 tonnes'], ['Area', 'Klang Valley'], ['Includes', 'Driver and fuel']] } },
      'Pallet storage, per month': { q: ['warehouse pallet racking', 'warehouse storage pallets'], set: { availability: 'available', lead: 0, specs: [['Unit', 'Per pallet, per month'], ['Security', 'Guarded, CCTV']] } },
    },
  },
  digital: {
    banner: 'web design laptop office', gallery: ['web design', 'social media smartphone'],
    items: {
      'Five-page business website': { q: ['website design laptop', 'web design workspace'], set: { availability: 'made_to_order', lead: 14, specs: [['Pages', 'Five'], ['Includes', 'Mobile layout, contact form, one year hosting']] } },
      'Social media management, monthly': { q: ['social media smartphone', 'social media marketing'], set: { availability: 'available', lead: 5, specs: [['Posts', 'Twelve a month'], ['Platforms', 'Facebook, Instagram']] } },
    },
  },
  furniture: {
    banner: 'rattan furniture workshop', gallery: ['rattan chair', 'wooden dining table', 'furniture workshop carpenter'], featured: true,
    items: {
      'Rattan cafe chair': { q: ['rattan chair', 'rattan cafe chair'], set: { availability: 'made_to_order', lead: 21, delivery: 'Delivered and assembled in Peninsular Malaysia', specs: [['Material', 'Natural rattan, steel frame'], ['Seat height', '45 cm'], ['Finish', 'Clear lacquer']] } },
      'Solid timber dining table, 6-seater': { q: ['wooden dining table', 'solid wood dining table'], set: { availability: 'made_to_order', lead: 28, delivery: 'Delivered and assembled in Peninsular Malaysia', specs: [['Seats', 'Six'], ['Material', 'Solid timber'], ['Size', '180 x 90 cm']] } },
    },
    projects: [{ name: 'Rattan chairs and tables for a Penang cafe', desc: 'Forty chairs and twelve tables made to match the cafe interior, delivered in one trip.', date: '2026-06', q: ['rattan furniture', 'rattan chairs', 'cafe chairs terrace'] }],
  },
  construction: {
    banner: 'construction site building materials', gallery: ['cement bags', 'red bricks'],
    items: {
      'Portland cement, 50 kg bag': { q: ['cement bags', 'portland cement bag'], set: { availability: 'available', lead: 1, delivery: 'Lorry delivery to site, Klang Valley', specs: [['Pack', '50 kg bag'], ['Type', 'Ordinary Portland cement']] } },
      'Clay brick, standard': { q: ['clay bricks stack', 'red bricks pile'], set: { availability: 'available', lead: 2, specs: [['Type', 'Standard clay brick'], ['Sold', 'Per piece, pallet of 500']] } },
    },
  },
  grocery: {
    banner: 'grocery wholesale warehouse', gallery: ['rice sacks', 'cooking oil bottles'],
    items: {
      'Local white rice, 10 kg': { q: ['rice sack', 'white rice grains'], set: { availability: 'available', lead: 1, specs: [['Pack', '10 kg'], ['Grade', 'Local white rice']] } },
      'Cooking oil, 5 kg bottle': { q: ['cooking oil bottle', 'palm cooking oil'], set: { availability: 'available', lead: 1, specs: [['Pack', '5 kg bottle'], ['Type', 'Palm cooking oil']] } },
    },
  },
  beauty: {
    banner: 'beauty salon', gallery: ['salon towels', 'hair salon'],
    items: {
      'Salon towel set, 12 pieces': { q: ['towels', 'folded towels', 'spa towels'], set: { availability: 'available', lead: 2, specs: [['Set', '12 pieces'], ['Fabric', '100% cotton']] } },
      'Product training session': { q: ['salon training', 'beauty training class'], set: { availability: 'available', lead: 7, specs: [['Length', 'Two hours'], ['Where', 'Your salon or ours']] } },
    },
  },
  engineering: {
    banner: 'cnc machining workshop', gallery: ['spur gear', 'cnc machined parts'],
    items: {
      'Spur gear, module 2, to drawing': { q: ['spur gear', 'steel gears'], set: { availability: 'made_to_order', lead: 10, specs: [['Module', '2'], ['Made', 'To your drawing']] } },
      'CNC prototype part': { q: ['cnc machining', 'cnc milling machine', 'machined aluminium part'], set: { availability: 'made_to_order', lead: 7, specs: [['Process', 'CNC milling and turning'], ['Send us', 'A drawing or 3D file']] } },
    },
  },
  millet: {
    banner: 'millet grain', gallery: ['finger millet', 'millet snacks'],
    items: {
      'Finger millet flour, 1 kg': { q: ['finger millet flour', 'ragi flour'], set: { availability: 'available', lead: 2, delivery: 'Courier nationwide', specs: [['Pack', '1 kg'], ['Grain', 'Finger millet (ragi)']] } },
      'Mixed millet snack pack': { q: ['millet snack', 'millet cookies'], set: { availability: 'limited', lead: 3, delivery: 'Courier nationwide', specs: [['Contents', 'Assorted millet snacks'], ['Pack', 'Gift pack']] } },
    },
  },
  castings: {
    banner: 'foundry casting', gallery: ['iron casting', 'foundry molten metal'],
    items: {
      'Pump body casting, to drawing': { q: ['casting foundry', 'cast iron', 'pump housing'], set: { availability: 'made_to_order', lead: 21, specs: [['Material', 'Grey cast iron'], ['Made', 'To your drawing']] } },
    },
  },
  grill: {
    banner: 'grilled meat barbecue', gallery: ['barbecue grill', 'grilled skewers'],
    items: {
      'Private grill evening, per guest': { q: ['barbecue dinner party', 'grilled meat skewers'], set: { availability: 'available', lead: 5, specs: [['Price is', 'Per guest'], ['Includes', 'Grill, sides, dessert']] } },
    },
  },
};

export const MONOGRAM = [['#7a1f3d', '#f4e3c1'], ['#2f4a3a', '#e9f0ea'], ['#1f3a5f', '#e6edf5'], ['#5b3a1f', '#f3e9dc'], ['#3d2f5b', '#ece8f4']];
