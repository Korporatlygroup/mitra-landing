import type { PublicOpportunityType } from './public-opportunity';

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
  grant: [
    { key: 'grant-1', alt: 'Colourful shophouses on a street corner in Kuala Lumpur', photographer: 'Annie Hatuanh', source: 'https://unsplash.com/photos/Pl3ARurLdic' },
    { key: 'grant-2', alt: 'A street of historic shophouses in Kuala Lumpur', photographer: 'Hanna Lazar', source: 'https://unsplash.com/photos/8jIrGDQXeX8' },
    { key: 'grant-3', alt: 'A corner shop with an orange facade in Malaysia', photographer: 'Annie Hatuanh', source: 'https://unsplash.com/photos/UiFLUuHdSnU' },
    { key: 'grant-4', alt: 'A neighbourhood cafe on a street corner', photographer: 'Adrian Chin', source: 'https://unsplash.com/photos/KcsW497shnw' },
  ],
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
};

const SET: Partial<Record<PublicOpportunityType, string>> = { grant: 'grant', programme: 'grant', financing: 'financing', training: 'training', event: 'event', tender: 'tender', resource: 'resource' };

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** The photograph for a record, or null when this type has none (use the designed fallback). Stable for a given seed (the record's path). */
export function photoFor(type: PublicOpportunityType, seed: string): OpportunityPhoto | null {
  const set = SET[type] ? PHOTOS[SET[type]!] : undefined;
  return set?.length ? set[hash(seed) % set.length]! : null;
}
export const photoSrc = (key: string, w: 480 | 960 | 1440, ext: 'avif' | 'webp') => `/opportunity-photos/${key}-${w}.${ext}`;
