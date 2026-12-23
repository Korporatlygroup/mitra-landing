/** Business posts (migration 410): shapes, limits and checks shared by the server routes and the screens. */

export const POST_LIMITS = {
  body: 5000,
  caption: 200,
  image: { count: 10, bytes: 5 * 1024 * 1024 },
  video: { count: 1, bytes: 25 * 1024 * 1024, seconds: 180 },
  document: { count: 3, bytes: 10 * 1024 * 1024 },
} as const;

export type PostMediaKind = 'image' | 'video' | 'document';
export type PostStatus = 'draft' | 'published' | 'unpublished' | 'removed';

export const POST_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
export const POST_VIDEO_ACCEPT = 'video/mp4,video/webm';
export const POST_DOCUMENT_ACCEPT = '.pdf,.docx,.xlsx,.pptx';

export interface PostMedia {
  id: string;
  kind: PostMediaKind;
  mime_type: string;
  size_bytes: number;
  file_name: string;
  caption: string | null;
  /** Owner view only: a document is public only once 'clean'. Pictures and video are 'not_required'. */
  scan_status?: 'not_required' | 'pending' | 'clean' | 'infected' | 'failed';
}

export interface Post {
  id: string;
  body: string;
  link_url: string | null;
  pinned: boolean;
  published_at: string | null;
  updated_at: string;
  media: PostMedia[];
  status?: PostStatus;
  hidden?: boolean;
  hidden_reason?: string | null;
  version?: number;
  created_at?: string;
}

export interface PostBusiness { slug: string | null; name: string | null; logo_id: string | null; verified: boolean }

export interface PostSocial { likes: number; comments: number; liked: boolean; saved: boolean; own: boolean }
export type PostSocialMap = Record<string, PostSocial>;
export const EMPTY_SOCIAL: PostSocial = { likes: 0, comments: 0, liked: false, saved: false, own: false };
export interface FeedItem { business: PostBusiness; post: Post }
export type FeedFilter = 'latest' | 'following' | 'saved';
export const COMMENT_MAX = 1000;

export interface PostComment {
  id: string;
  parent_id: string | null;
  body: string;
  deleted: boolean;
  created_at: string;
  edited: boolean;
  /** The commenter's public business, or null when they have none. Never a personal name. */
  author: { name: string; slug: string; logo_id: string | null } | null;
  mine: boolean;
  can_delete: boolean;
}

export interface FollowState { followers: number; following: boolean; own: boolean }

export interface AdminPostComment {
  id: string;
  post_id: string;
  body: string;
  created_at: string;
  hidden: boolean;
  hidden_reason: string | null;
  business: PostBusiness;
  author: string | null;
  reports: { reason: string; created_at: string }[];
}

export interface AdminPost extends Post {
  org_id: string;
  business: PostBusiness;
  reports: { reason: string; note: string | null; created_at: string }[];
}

/** Images and documents open through this address; it checks who may see the file and then hands out a short-lived link. */
export const postMediaUrl = (id: string, download = false) => `/api/v1/post-media/${id}${download ? '?dl=1' : ''}`;
export const logoUrl = (logoId: string) => `/api/v1/listing-media/${logoId}`;

/** The video types we accept, read from the file's first bytes (never from its name or the browser's claim). */
export function videoKind(bytes: Uint8Array): { ext: 'mp4' | 'webm'; mime: 'video/mp4' | 'video/webm' } | null {
  if (bytes.length > 12 && String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp') return { ext: 'mp4', mime: 'video/mp4' };
  if (bytes.length > 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return { ext: 'webm', mime: 'video/webm' };
  return null;
}

/** Splits post text into plain text, web links and hashtags so screens can render them as elements (never as HTML). */
export function postTextParts(body: string): { type: 'text' | 'link' | 'tag'; value: string }[] {
  const out: { type: 'text' | 'link' | 'tag'; value: string }[] = [];
  const re = /(https?:\/\/[^\s<>"']+[^\s<>"'.,!?;:)\]])|((?<![\p{L}\p{N}_])#[\p{L}\p{M}\p{N}_]{2,50})/gu;
  let last = 0;
  for (const m of body.matchAll(re)) {
    if (m.index > last) out.push({ type: 'text', value: body.slice(last, m.index) });
    out.push({ type: m[1] ? 'link' : 'tag', value: m[0] });
    last = m.index + m[0].length;
  }
  if (last < body.length) out.push({ type: 'text', value: body.slice(last) });
  return out;
}
