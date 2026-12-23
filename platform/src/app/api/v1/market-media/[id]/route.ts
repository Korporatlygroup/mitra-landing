import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { ALLOWED_IMAGE_MIME } from '@/lib/http-safety';
import { uuidSchema } from '@/lib/schemas';
import { createClient } from '@/lib/supabase/server';
import { downloadFromBucket, LISTING_BUCKET } from '@/server/privileged';

export const dynamic = 'force-dynamic';

const BASE_HEADERS = {
  // The database is asked on every use, so a photo of a suspended or withdrawn item stops being served at once.
  'Cache-Control': 'private, no-cache',
  Vary: 'Cookie',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
};
const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Type': 'text/plain; charset=utf-8' } });

/** GET /api/v1/market-media/[id]: a photo of a product, service or piece of work. Anonymous visitors get photos of approved, published items only. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) return notFound();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('market_product_media_object', { p_id: id });
    if (error) return notFound();
    const { storage_path: path, mime_type: mime } = data as { storage_path: string; mime_type: string };
    if (!path?.startsWith('listings/') || !ALLOWED_IMAGE_MIME.has(mime)) return notFound();

    const etag = `"${createHash('sha256').update(`${id}:${path}`).digest('hex').slice(0, 32)}"`;
    if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { ...BASE_HEADERS, ETag: etag } });
    const blob = await downloadFromBucket(LISTING_BUCKET, path);
    if (!blob) return notFound();
    return new Response(blob.stream(), { status: 200, headers: { ...BASE_HEADERS, ETag: etag, 'Content-Type': mime, 'Content-Length': String(blob.size), 'Content-Disposition': 'inline' } });
  } catch {
    return notFound();
  }
}
