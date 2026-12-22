import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { mapRpcError } from '@/lib/errors';
import { ALLOWED_IMAGE_MIME, contentLengthVerdict, isSameOriginRequest } from '@/lib/http-safety';
import { MAX_IMAGE_BYTES, stripImage, validateImageUpload } from '@/lib/image-upload';
import { createClient } from '@/lib/supabase/server';
import { LIMITS, uploadUserKey } from '@/lib/throttle';
import * as priv from '@/server/privileged';
import { scanForUpload, scannerConfigured } from '@/server/scanner';
import { jsonFail, jsonOk } from '@/server/services/p5-http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const HEADERS = {
  'Cache-Control': 'private, no-store',
  Vary: 'Cookie',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
};
const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Type': 'text/plain; charset=utf-8' } });

/**
 * GET /api/v1/me/avatar: the signed-in person's own profile picture. Nobody else's is ever served: the picture is personal, it is
 * not part of the public business page, and the database function only answers for the caller.
 */
export async function GET() {
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return notFound();
    const { data, error } = await supabase.rpc('get_my_avatar');
    if (error || !data) return notFound();
    const { storage_path: path, mime_type: mime } = data as { storage_path: string; mime_type: string };
    if (!path?.startsWith(`avatars/${auth.user.id}/`) || !ALLOWED_IMAGE_MIME.has(mime)) return notFound();
    const blob = await priv.downloadFromBucket(priv.LISTING_BUCKET, path);
    if (!blob) return notFound();
    return new Response(blob.stream(), { status: 200, headers: { ...HEADERS, 'Content-Type': mime, 'Content-Length': String(blob.size), 'Content-Disposition': 'inline', ETag: `"${createHash('sha256').update(path).digest('hex').slice(0, 32)}"` } });
  } catch {
    return notFound();
  }
}

/**
 * POST multipart/form-data: `file` (png, jpeg or webp, at most 5 MiB). Same checks as every other upload: file type and size, metadata
 * stripped, malware scan. Nothing is stored unless the scan is clean.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isSameOriginRequest(request.headers, request.url)) return jsonFail('forbidden');
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    const user = auth.user;
    if (!user) return jsonFail('unauthenticated');
    if (!scannerConfigured()) return jsonFail('scanner_unavailable', 503);
    const verdict = contentLengthVerdict(request.headers, MAX_IMAGE_BYTES);
    if (verdict === 'missing') return jsonFail('file_empty', 411);
    if (verdict === 'too_large') return jsonFail('file_too_large');
    if (!(await priv.authAttempt(uploadUserKey(user.id), LIMITS.uploadUser.max, LIMITS.uploadUser.windowSeconds))) return jsonFail('rate_limited');

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return jsonFail('file_empty', 400);
    }
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) return jsonFail('file_empty');
    if (file.size > MAX_IMAGE_BYTES) return jsonFail('file_too_large');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const v = validateImageUpload({ fileName: file.name, declaredMime: file.type, bytes });
    if (!v.ok) return jsonFail(v.errorKey);
    const stripped = stripImage(bytes, v.kind);
    if (!stripped.ok) return jsonFail('file_unsafe_content');
    const scan = await scanForUpload(stripped.bytes);
    if (scan.status === 'infected') return jsonFail('file_infected');
    if (scan.status === 'unscannable') return jsonFail('file_unsafe_content');
    if (scan.status !== 'clean') return jsonFail('scanner_unavailable', 503);

    const path = `avatars/${user.id}/${crypto.randomUUID()}.${v.storageExt}`;
    if (!(await priv.uploadToBucket(priv.LISTING_BUCKET, path, stripped.bytes, v.mime)).ok) return jsonFail('upload_failed');
    const r = await priv.registerUserAvatar({ userId: user.id, mime: v.mime, storagePath: path });
    if (!r.ok) {
      await priv.deleteFromBucket(priv.LISTING_BUCKET, path);
      return jsonFail(mapRpcError(r.error));
    }
    if (r.replacedPath) await priv.deleteFromBucket(priv.LISTING_BUCKET, r.replacedPath);
    return jsonOk({}, 201);
  } catch {
    return jsonFail('internal');
  }
}

/** DELETE: removes the picture (the file is deleted too). */
export async function DELETE(request: NextRequest) {
  try {
    if (!isSameOriginRequest(request.headers, request.url)) return jsonFail('forbidden');
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return jsonFail('unauthenticated');
    const { data, error } = await supabase.rpc('remove_my_avatar');
    if (error) return jsonFail(mapRpcError(error));
    const replaced = (data as { replaced_path: string | null }).replaced_path;
    if (replaced) await priv.deleteFromBucket(priv.LISTING_BUCKET, replaced);
    return jsonOk({}, 200);
  } catch {
    return jsonFail('internal');
  }
}
