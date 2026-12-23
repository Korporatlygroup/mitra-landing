import map from '@/content/programme-photos.json';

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

export function programmePhotoKey(path: string): string | undefined {
  const slug = programmeSlug(path);
  return slug ? PROGRAMMES[slug]?.photo : undefined;
}

export const PROGRAMME_PHOTO_COUNT = Object.keys(PROGRAMMES).length;
