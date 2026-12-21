import type { PublicOpportunityType } from './public-opportunity';

/**
 * Illustrative photographs for the public opportunity pages. One per type, never a photo of the actual programme, agency, event or
 * business, and always labelled "Illustrative image". All are from Unsplash under the Unsplash License (free for commercial use, no
 * permission or attribution required; credit is given anyway). Files: public/opportunity-photos/<key>-{480,960,1440}.{avif,webp}
 * (16:9 crops, optimised). The same record is in public/opportunity-photos/credits.json.
 */
export interface OpportunityPhoto {
  key: string;
  alt: string;
  photographer: string;
  source: string;
}

export const PHOTO_LICENCE = { name: 'Unsplash License', url: 'https://unsplash.com/license' } as const;

export const PHOTOS: Record<string, OpportunityPhoto> = {
  grant: { key: 'grant', alt: 'Colourful shophouses on a street corner in Kuala Lumpur', photographer: 'Annie Hatuanh', source: 'https://unsplash.com/photos/Pl3ARurLdic' },
  financing: { key: 'financing', alt: 'Glass and steel office tower seen from below', photographer: 'Ruslan Valeev', source: 'https://unsplash.com/photos/nt_LpPGKOWU' },
  training: { key: 'training', alt: 'A trainer presenting to a small group seated at a table', photographer: 'Vitaly Gariev', source: 'https://unsplash.com/photos/w4j16upQBqE' },
  event: { key: 'event', alt: 'A busy trade exhibition hall with many booths', photographer: 'Euronewsweek Media', source: 'https://unsplash.com/photos/KVvEpFVq_-U' },
  tender: { key: 'tender', alt: 'Aerial view of a coastal highway interchange beside a city', photographer: 'Drone Master', source: 'https://unsplash.com/photos/5TZQdwl_h_U' },
  resource: { key: 'resource', alt: 'Printed forms and a pen on a wooden desk', photographer: '2H Media', source: 'https://unsplash.com/photos/PUd6C90Isp0' },
  announcement: { key: 'announcement', alt: 'The Kuala Lumpur skyline with the Petronas Towers at night', photographer: 'Egor', source: 'https://unsplash.com/photos/dfIAvNhmPcM' },
};

const MAP: Record<PublicOpportunityType, string> = { grant: 'grant', programme: 'grant', financing: 'financing', training: 'training', event: 'event', tender: 'tender', resource: 'resource', announcement: 'announcement', news: 'announcement' };
export const photoFor = (type: PublicOpportunityType): OpportunityPhoto => PHOTOS[MAP[type]]!;
export const photoSrc = (key: string, w: 480 | 960 | 1440, ext: 'avif' | 'webp') => `/opportunity-photos/${key}-${w}.${ext}`;
