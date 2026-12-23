import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { prepareStoredBytes, validateAttachment } from '@/lib/attachment-validate';
import { mapRpcError } from '@/lib/errors';
import { contentLengthVerdict, isSameOriginRequest } from '@/lib/http-safety';
import { stripImage, validateImageUpload } from '@/lib/image-upload';
import { requiresMfa } from '@/lib/permissions';
import { POST_LIMITS, videoKind, type PostMediaKind } from '@/lib/posts';
import { uuidSchema } from '@/lib/schemas';
import { createClient } from '@/lib/supabase/server';
import { LIMITS, uploadOrgKey, uploadUserKey } from '@/lib/throttle';
import * as priv from '@/server/privileged';
import { getMfaStatus } from '@/server/services/mfa';
import { getRolePermissions, listMyMemberships } from '@/server/services/orgs';
import { jsonFail, jsonOk } from '@/server/services/p5-http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Context = { params: Promise<{ id: string; postId: string }> };

async function editor(request: NextRequest, context: Context) {
  if (!isSameOriginRequest(request.headers, request.url)) return { fail: jsonFail('forbidden') };
  const { id: orgId, postId } = await context.params;
  if (!uuidSchema.safeParse(orgId).success || !uuidSchema.safeParse(postId).success) return { fail: jsonFail('not_found') };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return { fail: jsonFail('unauthenticated') };
  const mine = (await listMyMemberships(supabase, user.id)).find((m) => m.org.id === orgId);
  if (!mine || mine.org.type !== 'business' || !(await getRolePermissions(supabase, mine.role)).has('business:edit')) return { fail: jsonFail('forbidden') };
  if (requiresMfa(mine.role, mine.org.type) && (await getMfaStatus(supabase)).currentLevel !== 'aal2') return { fail: jsonFail('forbidden') };
  return { supabase, user, orgId, postId };
}

/** Checks the real content of a file and returns what may be stored. Pictures lose their metadata. */
function prepare(file: File, bytes: Uint8Array): { ok: true; kind: PostMediaKind; bytes: Uint8Array; mime: string; ext: string } | { ok: false; errorKey: string } {
  const video = videoKind(bytes);
  if (video) {
    return bytes.length > POST_LIMITS.video.bytes ? { ok: false, errorKey: 'file_too_large' } : { ok: true, kind: 'video', bytes, mime: video.mime, ext: video.ext };
  }
  if (file.type.startsWith('image/')) {
    if (bytes.length > POST_LIMITS.image.bytes) return { ok: false, errorKey: 'file_too_large' };
    const v = validateImageUpload({ fileName: file.name, declaredMime: file.type, bytes });
    if (!v.ok) return { ok: false, errorKey: v.errorKey };
    const s = stripImage(bytes, v.kind);
    return s.ok ? { ok: true, kind: 'image', bytes: s.bytes, mime: v.mime, ext: v.storageExt } : { ok: false, errorKey: 'file_unsafe_content' };
  }
  if (bytes.length > POST_LIMITS.document.bytes) return { ok: false, errorKey: 'file_too_large' };
  const d = validateAttachment({ fileName: file.name, declaredMime: file.type, bytes });
  if (!d.ok || !['pdf', 'docx', 'xlsx', 'pptx'].includes(d.kind)) return { ok: false, errorKey: 'file_type_not_allowed' };
  const s = prepareStoredBytes(bytes, d);
  return s.ok ? { ok: true, kind: 'document', bytes: s.bytes, mime: d.mime, ext: d.kind } : { ok: false, errorKey: 'file_unsafe_content' };
}

/**
 * POST multipart/form-data: `file`. JPEG, PNG or WebP up to 5 MB; MP4 or WebM up to 25 MB; PDF, Word, Excel or PowerPoint up to 10 MB.
 * No virus scan (owner decision, 23 Dec 2026): the file is public as soon as its post is. Answers `{ ok: true, id }`.
 */
export async function POST(request: NextRequest, context: Context) {
  try {
    const who = await editor(request, context);
    if ('fail' in who) return who.fail;
    const verdict = contentLengthVerdict(request.headers, POST_LIMITS.video.bytes);
    if (verdict === 'missing') return jsonFail('file_empty', 411);
    if (verdict === 'too_large') return jsonFail('file_too_large');
    const userOk = await priv.authAttempt(uploadUserKey(who.user.id), LIMITS.uploadUser.max, LIMITS.uploadUser.windowSeconds);
    const orgOk = await priv.authAttempt(uploadOrgKey(who.orgId), LIMITS.uploadOrg.max, LIMITS.uploadOrg.windowSeconds);
    if (!userOk || !orgOk) return jsonFail('rate_limited');

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return jsonFail('file_empty', 400);
    }
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) return jsonFail('file_empty');
    if (file.size > POST_LIMITS.video.bytes) return jsonFail('file_too_large');
    const p = prepare(file, new Uint8Array(await file.arrayBuffer()));
    if (!p.ok) return jsonFail(p.errorKey);

    const path = `posts/${who.orgId}/${crypto.randomUUID()}.${p.ext}`;
    if (!(await priv.uploadToBucket(priv.POST_BUCKET, path, p.bytes, p.mime)).ok) return jsonFail('upload_failed');
    const name = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, '').slice(-160) || `file.${p.ext}`;
    const r = await priv.registerPostMedia({
      orgId: who.orgId, userId: who.user.id, postId: who.postId, kind: p.kind, mime: p.mime, size: p.bytes.length,
      sha256: createHash('sha256').update(p.bytes).digest('hex'), storagePath: path, fileName: name,
    });
    if (!r.ok) {
      await priv.deleteFromBucket(priv.POST_BUCKET, path);
      return jsonFail(mapRpcError(r.error));
    }
    return jsonOk({ id: r.id }, 201);
  } catch {
    return jsonFail('internal');
  }
}

/** DELETE ?media=<id>: removes one file; the sweep deletes the stored object. Answers `{ ok: true }`. */
export async function DELETE(request: NextRequest, context: Context) {
  try {
    const who = await editor(request, context);
    if ('fail' in who) return who.fail;
    const media = uuidSchema.safeParse(request.nextUrl.searchParams.get('media'));
    if (!media.success) return jsonFail('invalid_data');
    const { error } = await who.supabase.rpc('remove_post_media', { p_org: who.orgId, p_media: media.data });
    return error ? jsonFail(mapRpcError(error)) : jsonOk({}, 200);
  } catch {
    return jsonFail('internal');
  }
}
