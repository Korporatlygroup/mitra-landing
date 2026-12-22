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
  ],
  manufacturing: [
    { key: 'manufacturing-1', alt: "A worker in a factory handling equipment", photographer: "Alireza Hatami", source: 'https://unsplash.com/photos/zekShM5_K64' },
    { key: 'manufacturing-2', alt: "Workers sewing textiles in a large factory", photographer: "EqualStock", source: 'https://unsplash.com/photos/dh1EDCiQ6lg' },
  ],
  food: [
    { key: 'food-1', alt: "People grilling satay at an outdoor food stall", photographer: "Kelvin Zyteng", source: 'https://unsplash.com/photos/dbncYfDL1aE' },
    { key: 'food-2', alt: "A cook at a street food stall", photographer: "Kishor", source: 'https://unsplash.com/photos/ak54gAwKBKk' },
  ],
  agriculture: [
    { key: 'agriculture-1', alt: "Two people working with a laptop outside a greenhouse", photographer: "Land O'Lakes, Inc.", source: 'https://unsplash.com/photos/JUivXruBs2U' },
    { key: 'agriculture-2', alt: "Two people tending plants in a greenhouse", photographer: "Vitaly Gariev", source: 'https://unsplash.com/photos/vVT5-IhHl64' },
  ],
  trade: [
    { key: 'trade-1', alt: "A container ship guided by tugboats in port", photographer: "william william", source: 'https://unsplash.com/photos/NndKt2kF1L4' },
    { key: 'trade-2', alt: "A woman working at a computer in a warehouse", photographer: "EqualStock", source: 'https://unsplash.com/photos/F4jr9DQMyqc' },
  ],
  women: [
    { key: 'women-1', alt: "Four women meeting at a cafe table", photographer: "LinkedIn Sales Solutions", source: 'https://unsplash.com/photos/IjkIOe-2fF4' },
    { key: 'women-2', alt: "Two women collaborating in an office", photographer: "LinkedIn Sales Solutions", source: 'https://unsplash.com/photos/46bom4lObsA' },
  ],
  youth: [
    { key: 'youth-1', alt: "Young people working on laptops in an office", photographer: "Annie Spratt", source: 'https://unsplash.com/photos/sggw4-qDD54' },
    { key: 'youth-2', alt: "Colleagues laughing together at a laptop", photographer: "Cherrydeck", source: 'https://unsplash.com/photos/rMILC1PIwM0' },
  ],
  energy: [
    { key: 'energy-1', alt: "A technician installing a solar panel", photographer: "Markus Spiske", source: 'https://unsplash.com/photos/rNn_TU8dvoY' },
    { key: 'energy-2', alt: "A worker in a safety vest and hard hat at a solar site", photographer: "Sikwe Scarter", source: 'https://unsplash.com/photos/hBE96YanOlM' },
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

export const photoByKey = (key: string): OpportunityPhoto | null => Object.values(PHOTOS).flat().find((p) => p.key === key) ?? null;

export const photoSrc = (key: string, w: 480 | 960 | 1440, ext: 'avif' | 'webp') => `/opportunity-photos/${key}-${w}.${ext}`;
