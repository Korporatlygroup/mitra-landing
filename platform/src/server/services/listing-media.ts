import type { Db } from './result';

import { GALLERY_KINDS, isMediaKind, type MediaKind, type MediaSlotState } from '@/lib/media-kinds';

export { GALLERY_KINDS, GALLERY_SLOTS, isMediaKind, MEDIA_KINDS, type MediaKind, type MediaSlotState } from '@/lib/media-kinds';

export interface OwnerMedia {
  id: string;
  kind: MediaKind;
  state: 'draft' | 'live';
  /** A waiting draft that removes the live image. */
  removal: boolean;
}
export interface MediaIds {
  logo?: string;
  banner?: string;
  /** Approved gallery photos, in display order. */
  gallery?: string[];
}

/** Approved images of published listings, by slug. Images are decoration: a failure shows the monogram, never an error. */
export async function publicMedia(db: Db, slugs: string[]): Promise<Map<string, MediaIds>> {
  const out = new Map<string, MediaIds>();
  if (slugs.length === 0) return out;
  const { data } = await db.rpc('get_listing_media', { p_slugs: slugs });
  const rows = ((data ?? []) as { slug: string; kind: MediaKind; id: string }[]).filter((r) => isMediaKind(r.kind));
  for (const r of rows) {
    const cur = out.get(r.slug) ?? {};
    if (r.kind === 'logo' || r.kind === 'banner') cur[r.kind] = r.id;
    else (cur.gallery ??= []).push(r.id);
    out.set(r.slug, cur);
  }
  // Display order follows the slot number, not the order the database happened to return.
  for (const [slug, ids] of out) {
    if (!ids.gallery) continue;
    const slotOf = (id: string) => Number(rows.find((r) => r.slug === slug && r.id === id)?.kind.slice(8));
    ids.gallery.sort((a, b) => slotOf(a) - slotOf(b));
  }
  return out;
}

export async function ownerMedia(db: Db, orgId: string): Promise<OwnerMedia[]> {
  const { data } = await db.rpc('list_org_listing_media', { p_org: orgId });
  return ((data ?? []) as OwnerMedia[]).filter((r) => isMediaKind(r.kind));
}

export function slotState(rows: OwnerMedia[], kind: MediaKind): MediaSlotState {
  const d = rows.find((m) => m.kind === kind && m.state === 'draft');
  return { live: rows.find((m) => m.kind === kind && m.state === 'live')?.id, waiting: d && !d.removal ? d.id : undefined, removing: Boolean(d?.removal) };
}

/** What the page will look like once approved: the waiting draft wins over the live image. */
export function draftMedia(rows: OwnerMedia[]): MediaIds {
  const pick = (kind: MediaKind) => {
    const draft = rows.find((r) => r.kind === kind && r.state === 'draft');
    if (draft) return draft.removal ? undefined : draft.id;
    return rows.find((r) => r.kind === kind && r.state === 'live')?.id;
  };
  const gallery = GALLERY_KINDS.map((k) => pick(k as MediaKind)).filter((x): x is string => Boolean(x));
  return { logo: pick('logo'), banner: pick('banner'), gallery };
}

/** Whether the signed-in person has a personal profile picture (it is never public). */
export async function myAvatarExists(db: Db): Promise<boolean> {
  const { data } = await db.rpc('get_my_avatar');
  return Boolean(data);
}
