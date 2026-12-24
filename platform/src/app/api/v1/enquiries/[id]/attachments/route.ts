import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { attachmentPath, prepareStoredBytes, validateAttachment } from '@/lib/attachment-validate';
import { MAX_ATTACHMENT_BYTES } from '@/lib/attachments';
import { mapRpcError } from '@/lib/errors';
import { contentLengthVerdict, isSameOriginRequest } from '@/lib/http-safety';
import { uuidSchema } from '@/lib/schemas';
import { createClient } from '@/lib/supabase/server';
import { LIMITS, messageUploadKey } from '@/lib/throttle';
import { sanitizeFileName } from '@/lib/upload';
import * as priv from '@/server/privileged';
import { jsonFail, jsonOk } from '@/server/services/p5-http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST /api/v1/enquiries/[id]/attachments   multipart/form-data: `file` (one file; the browser sends several as several requests, so each has its own progress)
 *
 * Order of checks: same origin, signed in, size bounded from Content-Length before the body is read, the database authorises this person for this
 * conversation (member with permission to write, conversation open, limits), per-person throttle, then the bytes: type by magic bytes against the
 * allow-list, extension and declared type agree, photo metadata stripped, hash. Message files are not virus-scanned (owner decision, 23 Dec 2026): the type allow-list and
 * content checks above are the control. The file is not part of any message until the sender sends it (post_enquiry_message_with_attachments).
 * Responses: `{ ok: true, id, name, mime, size, width, height, status }` or `{ ok: false, errorKey }`.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    if (!isSameOriginRequest(request.headers, request.url)) return jsonFail('forbidden');
    const { id: enquiryId } = await context.params;
    if (!uuidSchema.safeParse(enquiryId).success) return jsonFail('not_found');

    const supabase = await createClient();
    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return jsonFail('unauthenticated');

    const verdict = contentLengthVerdict(request.headers, MAX_ATTACHMENT_BYTES);
    if (verdict === 'missing') return jsonFail('file_empty', 411);
    if (verdict === 'too_large') return jsonFail('file_too_large');

    // The database decides whether this person may attach to this conversation; anyone else gets the same "not found".
    const { error: authError } = await supabase.rpc('authorize_message_attachment_upload', { p_enquiry: enquiryId });
    if (authError) return jsonFail(authError.code === 'PT404' ? 'not_found' : mapRpcError(authError));

    if (!(await priv.authAttempt(messageUploadKey(user.id), LIMITS.messageUploadUser.max, LIMITS.messageUploadUser.windowSeconds))) return jsonFail('rate_limited');

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return jsonFail('file_empty', 400);
    }
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) return jsonFail('file_empty');
    if (file.size > MAX_ATTACHMENT_BYTES) return jsonFail('file_too_large');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const sha256Of = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

    const valid = validateAttachment({ fileName: file.name, declaredMime: file.type, bytes });
    if (!valid.ok) {
      await priv.recordRejectedMessageUpload(enquiryId, user.id, valid.reason, sha256Of(bytes));
      return jsonFail(valid.errorKey);
    }
    const prepared = prepareStoredBytes(bytes, valid);
    if (!prepared.ok) {
      await priv.recordRejectedMessageUpload(enquiryId, user.id, 'unsafe_content', sha256Of(bytes));
      return jsonFail('file_unsafe_content');
    }
    const stored = prepared.bytes;
    const sha256 = sha256Of(stored);

    const path = attachmentPath(enquiryId, crypto.randomUUID(), valid.storageExt);
    if (!(await priv.uploadToBucket(priv.MESSAGE_BUCKET, path, stored, valid.mime)).ok) return jsonFail('upload_failed');
    const name = sanitizeFileName(file.name);
    const registered = await priv.registerMessageAttachment({
      enquiry: enquiryId, user: user.id, name, mime: valid.mime, size: stored.length, sha256, path,
      width: valid.width, height: valid.height, scanStatus: 'clean', scanEngine: 'not_scanned',
    });
    if (!registered.ok) {
      await priv.deleteFromBucket(priv.MESSAGE_BUCKET, path);
      return jsonFail(mapRpcError(registered.error));
    }
    return jsonOk({ id: registered.id, name, mime: valid.mime, size: stored.length, width: valid.width, height: valid.height, status: 'clean' }, 201);
  } catch {
    return jsonFail('internal');
  }
}
