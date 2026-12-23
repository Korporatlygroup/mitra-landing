import type { PublicOpportunityType } from './public-opportunity';
import { programmePhotoKey } from './programme-photo-map';

/**
 * Illustrative photographs for the public opportunity pages: several per type, chosen deterministically per record (the same record
 * always gets the same picture). Never a photo of the actual programme, agency, event or business, and always labelled "Illustrative
 * image". Types with no relevant photograph (announcements, news without a cover) get a designed fallback instead. All are from
 * Unsplash under the Unsplash License (free for commercial use, no permission or attribution required; credit is given anyway).
 * Files: public/opportunity-photos/<key>-{480,960,1440}.{avif,webp} (16:9 crops). The same record is in public/opportunity-photos/credits.json.
 */
export interface OpportunityPhoto {
  key: string;
  alt: string;
  photographer: string;
  source: string;
}

export const PHOTO_LICENCE = { name: 'Unsplash License', url: 'https://unsplash.com/license' } as const;

export const PHOTOS: Record<string, OpportunityPhoto[]> = {
  financing: [
    { key: 'financing-1', alt: 'Glass and steel office tower seen from below', photographer: 'Ruslan Valeev', source: 'https://unsplash.com/photos/nt_LpPGKOWU' },
    { key: 'financing-2', alt: 'A calculator, coins and banknotes on a desk', photographer: 'Sasun Bughdaryan', source: 'https://unsplash.com/photos/X4VwfPzy_2o' },
    { key: 'financing-3', alt: 'A calculator on papers with a pen', photographer: 'FIN', source: 'https://unsplash.com/photos/741iShluYhk' },
    { key: 'financing-4', alt: 'A teal calculator and a white pen', photographer: 'Sasun Bughdaryan', source: 'https://unsplash.com/photos/mQ4dmENW2sM' },
  ],
  training: [
    { key: 'training-1', alt: 'A trainer presenting to a small group seated at a table', photographer: 'Vitaly Gariev', source: 'https://unsplash.com/photos/w4j16upQBqE' },
    { key: 'training-2', alt: 'A presenter and a group around a table with laptops', photographer: 'Campaign Creators', source: 'https://unsplash.com/photos/gMsnXqILjp4' },
    { key: 'training-3', alt: 'A group in a room with a projector screen', photographer: 'Quilia', source: 'https://unsplash.com/photos/1-aA2Fadydc' },
    { key: 'training-4', alt: 'A presenter in a modern office meeting room', photographer: 'Vitaly Gariev', source: 'https://unsplash.com/photos/TCZ12fCpFVw' },
    { key: 'training-5', alt: 'Team of workers in a meeting', photographer: 'Matheus Bertelli', source: 'https://www.pexels.com/photo/15141493/' },
    { key: 'training-6', alt: 'People learning about technology in a class', photographer: 'Mediahooch Pixels', source: 'https://www.pexels.com/photo/16385072/' },
    { key: 'training-7', alt: 'Colleagues listening to a presentation', photographer: 'Anna Shvets', source: 'https://www.pexels.com/photo/5324985/' },
  ],
  event: [
    { key: 'event-1', alt: 'A busy trade exhibition hall with many booths', photographer: 'Euronewsweek Media', source: 'https://unsplash.com/photos/KVvEpFVq_-U' },
  ],
  tender: [
    { key: 'tender-1', alt: 'Aerial view of a coastal highway interchange beside a city', photographer: 'Drone Master', source: 'https://unsplash.com/photos/5TZQdwl_h_U' },
  ],
  resource: [
    { key: 'resource-1', alt: 'Printed forms and a pen on a wooden desk', photographer: '2H Media', source: 'https://unsplash.com/photos/PUd6C90Isp0' },
    { key: 'resource-2', alt: 'Forms, a pen and a plant on a wooden desk', photographer: '2H Media', source: 'https://unsplash.com/photos/spScdgWY-_c' },
    { key: 'resource-3', alt: 'A laptop, notes and forms on a wooden desk', photographer: '2H Media', source: 'https://unsplash.com/photos/3q4V539j_bw' },
    { key: 'resource-4', alt: 'A notebook and laptop on a work desk', photographer: 'Yen Vu', source: 'https://unsplash.com/photos/TdgfSyDoWBE' },
  ],
  tech: [
    { key: 'tech-1', alt: "People coding at monitors in a workspace", photographer: "Compagnons", source: 'https://unsplash.com/photos/Im_cQ6hQo10' },
    { key: 'tech-2', alt: "People working on laptops at a table", photographer: "Annie Spratt", source: 'https://unsplash.com/photos/QckxruozjRg' },
    { key: 'tech-3', alt: 'Colleagues at desks using computers', photographer: 'cottonbro studio', source: 'https://www.pexels.com/photo/6804068/' },
    { key: 'tech-4', alt: 'Two developers working at computers', photographer: 'Mikhail Nilov', source: 'https://www.pexels.com/photo/7988079/' },
    { key: 'tech-5', alt: 'A man and a woman talking about programming', photographer: 'Mizuno K', source: 'https://www.pexels.com/photo/12899168/' },
    { key: 'tech-6', alt: 'Two colleagues working on computers', photographer: 'Mikhail Nilov', source: 'https://www.pexels.com/photo/7988116/' },
  ],
  manufacturing: [
    { key: 'manufacturing-1', alt: "A worker in a factory handling equipment", photographer: "Alireza Hatami", source: 'https://unsplash.com/photos/zekShM5_K64' },
    { key: 'manufacturing-2', alt: "Workers sewing textiles in a large factory", photographer: "EqualStock", source: 'https://unsplash.com/photos/dh1EDCiQ6lg' },
    { key: 'manufacturing-3', alt: 'People working in a factory', photographer: 'Mehmet Turgut Kirkgoz', source: 'https://www.pexels.com/photo/11765539/' },
    { key: 'manufacturing-4', alt: 'Worker operating industrial machinery', photographer: 'Galib Rahman Nadim', source: 'https://www.pexels.com/photo/39351198/' },
    { key: 'manufacturing-5', alt: 'Machinery in a factory', photographer: 'Rolled Alloys Specialty Metal Supplier', source: 'https://www.pexels.com/photo/8973132/' },
    { key: 'manufacturing-6', alt: 'Worker operating factory machinery', photographer: 'Hanna Alves', source: 'https://www.pexels.com/photo/28806603/' },
    { key: 'manufacturing-7', alt: 'Worker in a factory', photographer: 'Co Son Thanh Binh', source: 'https://www.pexels.com/photo/17937671/' },
  ],
  food: [
    { key: 'food-1', alt: "People grilling satay at an outdoor food stall", photographer: "Kelvin Zyteng", source: 'https://unsplash.com/photos/dbncYfDL1aE' },
    { key: 'food-2', alt: "A cook at a street food stall", photographer: "Kishor", source: 'https://unsplash.com/photos/ak54gAwKBKk' },
    { key: 'food-3', alt: 'Malaysian street food vendor at a market', photographer: 'Ahmad Shakir Shamsulbadri', source: 'https://www.pexels.com/photo/30887770/' },
    { key: 'food-4', alt: 'Street food vendor grilling skewers', photographer: 'Fitria Nunik', source: 'https://www.pexels.com/photo/37265040/' },
    { key: 'food-5', alt: 'Person grilling food', photographer: 'Nam Phong Bui', source: 'https://www.pexels.com/photo/2108837/' },
  ],
  agriculture: [
    { key: 'agriculture-1', alt: "Two people working with a laptop outside a greenhouse", photographer: "Land O'Lakes, Inc.", source: 'https://unsplash.com/photos/JUivXruBs2U' },
    { key: 'agriculture-2', alt: "Two people tending plants in a greenhouse", photographer: "Vitaly Gariev", source: 'https://unsplash.com/photos/vVT5-IhHl64' },
    { key: 'agriculture-3', alt: 'Farmer in a plantation giving a thumbs up', photographer: 'Gustavo Fring', source: 'https://www.pexels.com/photo/4975359/' },
    { key: 'agriculture-4', alt: 'Farmers harvesting crops in a palm grove', photographer: 'Eslam Mohammed Abdelmaksoud', source: 'https://www.pexels.com/photo/36199342/' },
    { key: 'agriculture-5', alt: 'Lettuce fields on a hillside', photographer: 'Justineliza', source: 'https://www.pexels.com/photo/38548879/' },
    { key: 'agriculture-6', alt: 'Farmers harvesting green vegetables', photographer: 'Aravind P.S', source: 'https://www.pexels.com/photo/41369948/' },
    { key: 'agriculture-7', alt: 'Rows of plants on a farm', photographer: 'Quang Nguyen Vinh', source: 'https://www.pexels.com/photo/12387342/' },
    { key: 'agriculture-8', alt: 'Rows of cabbages on a plantation', photographer: 'Quang Nguyen Vinh', source: 'https://www.pexels.com/photo/4669531/' },
  ],
  trade: [
    { key: 'trade-1', alt: "A container ship guided by tugboats in port", photographer: "william william", source: 'https://unsplash.com/photos/NndKt2kF1L4' },
    { key: 'trade-2', alt: "A woman working at a computer in a warehouse", photographer: "EqualStock", source: 'https://unsplash.com/photos/F4jr9DQMyqc' },
    { key: 'trade-3', alt: 'Woman photographing packages ready for shipping', photographer: 'Kampus Production', source: 'https://www.pexels.com/photo/7289734/' },
    { key: 'trade-4', alt: 'A woman packaging crockery for shipping', photographer: 'MART PRODUCTION', source: 'https://www.pexels.com/photo/7667443/' },
    { key: 'trade-5', alt: 'Woman using a tablet for warehouse inventory', photographer: 'Tima Miroshnichenko', source: 'https://www.pexels.com/photo/6169023/' },
  ],
  women: [
    { key: 'women-1', alt: "Four women meeting at a cafe table", photographer: "LinkedIn Sales Solutions", source: 'https://unsplash.com/photos/IjkIOe-2fF4' },
    { key: 'women-2', alt: "Two women collaborating in an office", photographer: "LinkedIn Sales Solutions", source: 'https://unsplash.com/photos/46bom4lObsA' },
    { key: 'women-3', alt: 'Portrait of a female entrepreneur', photographer: 'Daniel & Hannah Snipes', source: 'https://www.pexels.com/photo/33867528/' },
    { key: 'women-4', alt: 'Woman running an online store among boxes', photographer: 'Kampus Production', source: 'https://www.pexels.com/photo/7857589/' },
    { key: 'women-5', alt: 'A woman doing online business', photographer: 'RDNE Stock project', source: 'https://www.pexels.com/photo/7310142/' },
    { key: 'women-6', alt: 'Woman in a hijab carrying binders in an office', photographer: 'Ron Lach', source: 'https://www.pexels.com/photo/10347517/' },
    { key: 'women-7', alt: 'Woman using a laptop in a cafe', photographer: 'Beyzanur K.', source: 'https://www.pexels.com/photo/17609710/' },
    { key: 'women-8', alt: 'Professional woman in a hijab using a tablet at her desk', photographer: 'Jaya Santoso', source: 'https://www.pexels.com/photo/35528546/' },
  ],
  youth: [
    { key: 'youth-1', alt: "Young people working on laptops in an office", photographer: "Annie Spratt", source: 'https://unsplash.com/photos/sggw4-qDD54' },
    { key: 'youth-2', alt: "Colleagues laughing together at a laptop", photographer: "Cherrydeck", source: 'https://unsplash.com/photos/rMILC1PIwM0' },
    { key: 'youth-3', alt: 'Students studying on computers in a classroom', photographer: 'Thanh Do', source: 'https://www.pexels.com/photo/5530515/' },
    { key: 'youth-4', alt: 'People looking at a laptop', photographer: 'cottonbro studio', source: 'https://www.pexels.com/photo/7437489/' },
    { key: 'youth-5', alt: 'Young student with a marker and notebook', photographer: 'Zen Chung', source: 'https://www.pexels.com/photo/5538319/' },
  ],
  energy: [
    { key: 'energy-1', alt: "A technician installing a solar panel", photographer: "Markus Spiske", source: 'https://unsplash.com/photos/rNn_TU8dvoY' },
    { key: 'energy-2', alt: "A worker in a safety vest and hard hat at a solar site", photographer: "Sikwe Scarter", source: 'https://unsplash.com/photos/hBE96YanOlM' },
    { key: 'energy-3', alt: 'Technician inspecting a solar panel', photographer: 'Gustavo Fring', source: 'https://www.pexels.com/photo/4254170/' },
    { key: 'energy-4', alt: 'Technician inspecting solar panels', photographer: 'Gustavo Fring', source: 'https://www.pexels.com/photo/4254159/' },
  ],
  tourism: [
    { key: 'tourism-1', alt: 'Langkawi Sky Bridge above misty rainforest', photographer: 'Alakam Travel & Tourism', source: 'https://unsplash.com/photos/1c1CjDh0dbw' },
    { key: 'tourism-2', alt: 'Beach umbrellas and palm trees, Langkawi', photographer: 'Izuddin Helmi Adnan', source: 'https://unsplash.com/photos/c4G6738oV6U' },
    { key: 'tourism-3', alt: 'People on a beach under a wide sky', photographer: 'Jay Tun', source: 'https://unsplash.com/photos/0dF2fJjTHCw' },
    { key: 'tourism-4', alt: 'Petronas Twin Towers at blue hour, Kuala Lumpur', photographer: 'Alim', source: 'https://unsplash.com/photos/TDZKKlsJwCk' },
    { key: 'tourism-5', alt: 'Petronas Towers illuminated at night', photographer: 'Mu Pathan', source: 'https://www.pexels.com/photo/30575600/' },
    { key: 'tourism-6', alt: 'Aerial view of Kuala Lumpur on a clear day', photographer: 'Artem Korolev', source: 'https://www.pexels.com/photo/38320074/' },
    { key: 'tourism-7', alt: 'Monorail in Kuala Lumpur seen from below', photographer: 'Theodore Nguyen', source: 'https://www.pexels.com/photo/27135619/' },
    { key: 'tourism-8', alt: 'Terengganu drawbridge', photographer: 'Abdulaziz hasan', source: 'https://www.pexels.com/photo/38188380/' },
    { key: 'tourism-9', alt: 'Busy street scene in Kuala Lumpur', photographer: 'Sanjai Sudheesh', source: 'https://www.pexels.com/photo/31420732/' },
  ],
  community: [
    { key: 'community-1', alt: 'People around a fruit stand at a farmers market', photographer: 'Remy Gieling', source: 'https://unsplash.com/photos/H0v6g8FGvFQ' },
    { key: 'community-2', alt: 'Shoppers buying produce at a farmers market', photographer: 'Megan Bucknall', source: 'https://unsplash.com/photos/h7Z-yZbkgLM' },
    { key: 'community-3', alt: 'Overhead view of a group meeting', photographer: 'Thirdman', source: 'https://www.pexels.com/photo/7652045/' },
    { key: 'community-4', alt: 'People having a meeting', photographer: 'Mikhail Nilov', source: 'https://www.pexels.com/photo/8101929/' },
    { key: 'community-5', alt: 'A group meeting in an office', photographer: 'RDNE Stock project', source: 'https://www.pexels.com/photo/7845344/' },
  ],
  arts: [
    { key: 'arts-1', alt: 'A woman doing pottery', photographer: 'cottonbro studio', source: 'https://www.pexels.com/photo/6693569/' },
    { key: 'arts-2', alt: 'Hands crafting pottery in a studio', photographer: 'Raymond Petrik', source: 'https://www.pexels.com/photo/30712595/' },
    { key: 'arts-3', alt: 'Artisan hands shaping pottery on a wheel', photographer: 'Aakash Goel', source: 'https://www.pexels.com/photo/30147980/' },
    { key: 'arts-4', alt: 'Artisan in a traditional pottery workshop', photographer: 'Deniz Sengul', source: 'https://www.pexels.com/photo/34271948/' },
    { key: 'arts-5', alt: 'Women making crafts at a table', photographer: 'Jonathan Borba', source: 'https://www.pexels.com/photo/27837184/' },
    { key: 'arts-6', alt: 'Traditional batik printing in a workshop', photographer: 'Daniel Lee', source: 'https://www.pexels.com/photo/34161636/' },
    { key: 'arts-7', alt: 'Person making a clay pot', photographer: 'Roman Odintsov', source: 'https://www.pexels.com/photo/8063854/' },
  ],
  construction: [
    { key: 'construction-1', alt: 'Construction workers in helmets and reflective vests', photographer: 'Jose Carlos Alexandre', source: 'https://www.pexels.com/photo/17797264/' },
    { key: 'construction-2', alt: 'Men working on a construction site', photographer: 'Denniz Futalan', source: 'https://www.pexels.com/photo/4956918/' },
    { key: 'construction-3', alt: 'Two people in helmets walking on a construction site', photographer: 'Mikael Blomkvist', source: 'https://www.pexels.com/photo/8961259/' },
    { key: 'construction-4', alt: 'Workers in helmets on scaffolding', photographer: 'Boris Hamer', source: 'https://www.pexels.com/photo/14367420/' },
    { key: 'construction-5', alt: 'Worker at a construction site', photographer: 'illustrate Digital Ug', source: 'https://www.pexels.com/photo/19982408/' },
  ],
  logistics: [
    { key: 'logistics-1', alt: 'Container handling at a port', photographer: 'Alex Levis', source: 'https://www.pexels.com/photo/36771190/' },
    { key: 'logistics-2', alt: 'Crane lifting shipping containers at a port', photographer: 'Alex Levis', source: 'https://www.pexels.com/photo/36771191/' },
    { key: 'logistics-3', alt: 'Stacks of boxes ready for delivery', photographer: 'Polina Tankilevitch', source: 'https://www.pexels.com/photo/4440800/' },
    { key: 'logistics-4', alt: 'Parcels inside a delivery van', photographer: 'Tima Miroshnichenko', source: 'https://www.pexels.com/photo/6170458/' },
  ],
  health: [
    { key: 'health-1', alt: 'Health worker checking an elderly woman in a clinic', photographer: 'Lagos Food Bank Initiative', source: 'https://www.pexels.com/photo/8248433/' },
    { key: 'health-2', alt: 'Smiling healthcare professional in uniform', photographer: 'Sulaiman Ibrahim', source: 'https://www.pexels.com/photo/33836787/' },
    { key: 'health-3', alt: 'A nurse talking with a patient', photographer: 'Tima Miroshnichenko', source: 'https://www.pexels.com/photo/6010859/' },
    { key: 'health-4', alt: 'Two healthcare workers in conversation', photographer: 'Thirdman', source: 'https://www.pexels.com/photo/5327868/' },
  ],
  creative: [
    { key: 'creative-1', alt: 'Camera crew in a studio', photographer: 'Ron Lach', source: 'https://www.pexels.com/photo/8089249/' },
    { key: 'creative-2', alt: 'Director viewing a video', photographer: 'Ron Lach', source: 'https://www.pexels.com/photo/8089653/' },
    { key: 'creative-3', alt: 'A cameraman recording a scene', photographer: 'cottonbro studio', source: 'https://www.pexels.com/photo/6883811/' },
    { key: 'creative-4', alt: 'Camera crew standing near camera equipment', photographer: 'Minh Tri', source: 'https://www.pexels.com/photo/8799979/' },
  ],
};

// Which photo groups a type draws from when the record's words match no topic. Grants and programmes use people at work, never a storefront.
const SET: Partial<Record<PublicOpportunityType, string[]>> = { grant: ['youth', 'tech', 'trade'], programme: ['youth', 'tech', 'trade'], financing: ['financing'], training: ['training'], event: ['event'], tender: ['tender'], resource: ['resource'] };

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Topical groups, matched against the record's own title, summary and provider (first match wins). Words only, no guessing from images. */
const TOPICS: Array<[string, RegExp]> = [
  ['women', /\b(women|woman|wanita|female|lady|puan)\b/i],
  ['youth', /\b(youth|belia|graduate|graduan|school-leaver|young|tunas|undergraduate)\b/i],
  ['energy', /(energy|solar|renewable|hydrogen|low-carbon|ccus|electric mobility)/i],
  ['agriculture', /(agricultur|agropreneur|agro|farm|agri-?food|agritech|fisher|livestock|food security|bio-economy|tani\b)/i],
  ['food', /(\bfood\b|halal|hawker|penjaja|restaurant|beverage|f&b|catering)/i],
  ['tech', /(\bai\b|artificial intelligence|digital|technolog|software|semiconductor|chip design|cradle|mdec|mosti|pre-seed|pre-commerciali|startup|start-up|innovation)/i],
  ['manufacturing', /(manufactur|industr|machinery|factory|automation|equipment)/i],
  ['trade', /(export|matrade|logistic|transport|shipping|warehouse|market development|trade fair)/i],
  ['tourism', /(touris|pelancong|travel|hotel|homestay|langkawi)/i],
  ['arts', /(\barts?\b|culture|kebudayaan|budaya|craft|kraf|batik|heritage|warisan)/i],
  ['health', /(health|kesihatan|clinic|hospital|medical|perubatan|wellness)/i],
  ['construction', /(construct|binaan|\bibs\b|building|housing|perumahan)/i],
  ['community', /(cooperative|co-operative|koperasi|community|komuniti|kampung)/i],
  ['creative', /(creative|kreatif|content|kandungan|\bfilm\b|animation)/i],
];

/**
 * The photograph for a record, or null when nothing fits (use the designed fallback). Topic first (from the record's words), then its type;
 * stable for a given seed (the record's path), so the same record always gets the same picture.
 */
export function photoFor(type: PublicOpportunityType, seed: string, text = ''): OpportunityPhoto | null {
  const topic = type === 'event' || type === 'tender' ? undefined : TOPICS.find(([, re]) => re.test(text))?.[0];
  const set = topic ? PHOTOS[topic] : (SET[type] ?? []).flatMap((g) => PHOTOS[g] ?? []);
  return set?.length ? set[hash(seed) % set.length]! : null;
}
/** Candidate photos for a record, best first: its topic or type group, then the other topical groups (rotated by its hash) so a busy list never has to repeat. */
function candidates(type: PublicOpportunityType, seed: string, text: string): OpportunityPhoto[] {
  const topic = type === 'event' || type === 'tender' ? undefined : TOPICS.find(([, re]) => re.test(text))?.[0];
  const own = topic ? PHOTOS[topic] ?? [] : (SET[type] ?? []).flatMap((g) => PHOTOS[g] ?? []);
  const rot = (a: OpportunityPhoto[]) => (a.length ? [...a.slice(hash(seed) % a.length), ...a.slice(0, hash(seed) % a.length)] : a);
  const near = type === 'event' || type === 'tender' ? [] : TOPICS.map(([g]) => g).filter((g) => g !== topic).flatMap((g) => PHOTOS[g] ?? []);
  return [...rot(own), ...rot(near)];
}

/**
 * Photos for a whole list: topical and stable, and never the same picture twice within the view (or the `exclude` keys, such as the page's hero).
 * Items take their best unused candidate in list order; only when every candidate is used does a picture repeat.
 */
export function assignPhotos(items: Array<{ path: string; type: PublicOpportunityType; title: string; summary: string | null; provider: string | null }>, exclude: string[] = []): Record<string, string> {
  const used = new Set(exclude);
  const out: Record<string, string> = {};
  const recent: string[] = [];
  for (const it of items) {
    // A programme has one fixed picture (content file); it is kept unless a neighbour in this list already shows it.
    const fixed = programmePhotoKey(it.path);
    if (fixed && !exclude.includes(fixed) && !recent.slice(-2).includes(fixed)) {
      out[it.path] = fixed; used.add(fixed); recent.push(fixed);
      continue;
    }
    const c = candidates(it.type, it.path, [it.title, it.summary, it.provider].join(' '));
    const pick = c.find((p) => !used.has(p.key) && !recent.slice(-2).includes(p.key)) ?? c.find((p) => !used.has(p.key)) ?? c[0];
    if (pick) { out[it.path] = pick.key; used.add(pick.key); recent.push(pick.key); }
  }
  return out;
}

/** The subject group of a photograph (its key without the number), used for its translated description. */
export const photoGroup = (key: string): string => key.replace(/-\d+$/, '');
/** Where the photograph comes from, for its credit line. */
export const photoSite = (p: OpportunityPhoto): 'Unsplash' | 'Pexels' => (p.source.includes('pexels.com') ? 'Pexels' : 'Unsplash');

export const photoByKey = (key: string): OpportunityPhoto | null => Object.values(PHOTOS).flat().find((p) => p.key === key) ?? null;

export const photoSrc = (key: string, w: 480 | 960 | 1440, ext: 'avif' | 'webp') => `/opportunity-photos/${key}-${w}.${ext}`;
