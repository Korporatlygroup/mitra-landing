/** The logo and cover image, and up to six gallery photos (gallery_1 .. gallery_6, in display order). Shared by server and browser code. */
export const GALLERY_SLOTS = 6;
export const GALLERY_KINDS = Array.from({ length: GALLERY_SLOTS }, (_, i) => `gallery_${i + 1}`);
export const MEDIA_KINDS = ['logo', 'banner', ...GALLERY_KINDS] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const isMediaKind = (v: unknown): v is MediaKind => typeof v === 'string' && (MEDIA_KINDS as readonly string[]).includes(v);

/** One image slot as the owner sees it: what is public now, what is waiting for approval, and whether a removal is waiting. */
export interface MediaSlotState {
  live?: string;
  waiting?: string;
  removing: boolean;
}
