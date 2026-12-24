import map from '@/content/programme-photos.json';
import extra from '@/content/record-photos.json';

/**
 * One fixed licensed photograph per government programme, keyed by the programme's address slug (content file, no database change).
 * Every surface (catalogue, detail, saved, related, finder, home, public page) asks here first, so a programme shows the same picture everywhere.
 * Programmes not in the file fall back to the word- and type-based choice in opportunity-photos.ts.
 */
const PROGRAMMES = (map as { programmes: Record<string, { photo: string; topic: string; topical: boolean }> }).programmes;

/** The slug of a programme path such as `/business-help/cip-spark-c14b8f23` or `/en/business-help/...`, or null for any other kind of record. */
export function programmeSlug(path: string): string | null {
  const m = /(?:^|\/)business-help\/([^/?#]+)\/?$/.exec(path);
  return m && m[1] !== 'opportunities' && m[1] !== 'find' ? decodeURIComponent(m[1]) : null;
}

const RECORDS = (extra as { records: Record<string, string> }).records;

/** `kind/id` of an event, tender, resource or announcement path, or null for any other kind of record. */
export function recordId(path: string): string | null {
  const m = /(?:^|\/)business-help\/opportunities\/([a-z]+)\/([^/?#]+)\/?$/.exec(path);
  return m ? `${m[1]}/${decodeURIComponent(m[2]!)}` : null;
}

/** The one fixed photograph of a record (programme or other opportunity), if it has one. */
export function programmePhotoKey(path: string): string | undefined {
  const slug = programmeSlug(path);
  if (slug) return PROGRAMMES[slug]?.photo;
  const id = recordId(path);
  return id ? RECORDS[id] : undefined;
}

export const PROGRAMME_PHOTO_COUNT = Object.keys(PROGRAMMES).length;
