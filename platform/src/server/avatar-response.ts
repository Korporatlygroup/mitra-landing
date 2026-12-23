import { createHash } from 'node:crypto';
import { ALLOWED_IMAGE_MIME } from '@/lib/http-safety';

const HEADERS = {
  'Cache-Control': 'private, max-age=60',
  Vary: 'Cookie',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
};

export const avatarNotFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Type': 'text/plain; charset=utf-8' } });

/** Streams one person's picture from the private bucket. The caller has already been authorised by the database; the path is re-checked to belong to that person. */
export async function serveAvatar(ownerId: string, stored: unknown, download: (path: string) => Promise<Blob | null>, cache: 'private, no-store' | 'private, max-age=60' = 'private, max-age=60'): Promise<Response> {
  const { storage_path: path, mime_type: mime } = (stored ?? {}) as { storage_path?: string; mime_type?: string };
  if (!path || !mime || !path.startsWith(`avatars/${ownerId}/`) || !ALLOWED_IMAGE_MIME.has(mime)) return avatarNotFound();
  const blob = await download(path);
  if (!blob) return avatarNotFound();
  return new Response(blob.stream(), { status: 200, headers: { ...HEADERS, 'Cache-Control': cache, 'Content-Type': mime, 'Content-Length': String(blob.size), 'Content-Disposition': 'inline', ETag: `"${createHash('sha256').update(path).digest('hex').slice(0, 32)}"` } });
}
