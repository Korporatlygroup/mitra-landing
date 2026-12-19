import type { Db } from './result';

export type MediaKind = 'logo' | 'banner';
export interface OwnerMedia {
  id: string;
  kind: MediaKind;
  state: 'draft' | 'live';
  /** A waiting draft that removes the live image. */
  removal: boolean;
}
export type MediaIds = { logo?: string; banner?: string };

/** Approved images of published listings, by slug. Images are decoration: a failure shows the monogram, never an error. */
export async function publicMedia(db: Db, slugs: string[]): Promise<Map<string, MediaIds>> {
  const out = new Map<string, MediaIds>();
  if (slugs.length === 0) return out;
  const { data } = await db.rpc('get_listing_media', { p_slugs: slugs });
  for (const r of (data ?? []) as { slug: string; kind: MediaKind; id: string }[]) out.set(r.slug, { ...out.get(r.slug), [r.kind]: r.id });
  return out;
}

export async function ownerMedia(db: Db, orgId: string): Promise<OwnerMedia[]> {
  const { data } = await db.rpc('list_org_listing_media', { p_org: orgId });
  return (data ?? []) as OwnerMedia[];
}

/** What the page will look like once approved: the waiting draft wins over the live image. */
export function draftMedia(rows: OwnerMedia[]): MediaIds {
  const pick = (kind: MediaKind) => {
    const draft = rows.find((r) => r.kind === kind && r.state === 'draft');
    if (draft) return draft.removal ? undefined : draft.id;
    return rows.find((r) => r.kind === kind && r.state === 'live')?.id;
  };
  return { logo: pick('logo'), banner: pick('banner') };
}
