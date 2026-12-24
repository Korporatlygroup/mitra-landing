import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { prepareStoredBytes, validateAttachment } from '@/lib/attachment-validate';
import { mapRpcError } from '@/lib/errors';
import { contentLengthVerdict, isSameOriginRequest } from '@/lib/http-safety';
import { createClient } from '@/lib/supabase/server';
import { SUPPORT_LIMITS, supportVideoKind } from '@/lib/support';
import { LIMITS, uploadUserKey } from '@/lib/throttle';
import * as priv from '@/server/privileged';
import { scanForUpload } from '@/server/scanner';
import { jsonFail, jsonOk } from '@/server/services/p5-http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Checks the real content of a file and returns what may be stored. Pictures lose their location and camera details. */
function prepare(file: File, bytes: Uint8Array): { ok: true; kind: 'image' | 'video' | 'document'; bytes: Uint8Array; mime: string; ext: string } | { ok: false; errorKey: string } {
  const video = supportVideoKind(bytes);
  if (video) return { ok: true, kind: 'video', bytes, ...video };
  const v = validateAttachment({ fileName: file.name, declaredMime: file.type, bytes });
  if (!v.ok) return { ok: false, errorKey: v.errorKey };
  const s = prepareStoredBytes(bytes, v);
  return s.ok ? { ok: true, kind: v.category, bytes: s.bytes, mime: v.mime, ext: v.storageExt } : { ok: false, errorKey: 'file_unsafe_content' };
}

/**
 * POST multipart/form-data: `file`, for a Help & Feedback report that is being written. Photos and documents up to 10 MB, video up to
 * 25 MB. The file is private and stays closed until the virus scan passes; it is removed after a day if the report is never sent.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isSameOriginRequest(request.headers, request.url)) return jsonFail('forbidden');
    const { data } = await (await createClient()).auth.getUser();
    if (!data.user) return jsonFail('unauthenticated');
    const verdict = contentLengthVerdict(request.headers, SUPPORT_LIMITS.video);
    if (verdict === 'missing') return jsonFail('file_empty', 411);
    if (verdict === 'too_large') return jsonFail('file_too_large');
    if (!(await priv.authAttempt(uploadUserKey(data.user.id), LIMITS.uploadUser.max, LIMITS.uploadUser.windowSeconds))) return jsonFail('rate_limited');

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return jsonFail('file_empty', 400);
    }
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) return jsonFail('file_empty');
    if (file.size > SUPPORT_LIMITS.video) return jsonFail('file_too_large');
    const p = prepare(file, new Uint8Array(await file.arrayBuffer()));
    if (!p.ok) return jsonFail(p.errorKey);
    const scan = await scanForUpload(p.bytes);
    if (scan.status === 'infected') return jsonFail('file_infected');

    const path = `support/${data.user.id}/${crypto.randomUUID()}.${p.ext}`;
    if (!(await priv.uploadToBucket(priv.SUPPORT_BUCKET, path, p.bytes, p.mime)).ok) return jsonFail('upload_failed');
    const name = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, '').slice(-160) || `file.${p.ext}`;
    const r = await priv.registerSupportFile({ userId: data.user.id, kind: p.kind, mime: p.mime, size: p.bytes.length, sha256: createHash('sha256').update(p.bytes).digest('hex'), storagePath: path, fileName: name });
    if (!r.ok) {
      await priv.deleteFromBucket(priv.SUPPORT_BUCKET, path);
      return jsonFail(mapRpcError(r.error));
    }
    if (scan.status === 'clean') await priv.finishSupportScan(r.id, 'clean', scan.engine);
    return jsonOk({ id: r.id }, 201);
  } catch {
    return jsonFail('internal');
  }
}
