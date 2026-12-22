import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { mapRpcError } from '@/lib/errors';
import { contentLengthVerdict, isSameOriginRequest } from '@/lib/http-safety';
import { MAX_IMAGE_BYTES, stripImage, validateImageUpload } from '@/lib/image-upload';
import { requiresMfa } from '@/lib/permissions';
import { uuidSchema } from '@/lib/schemas';
import { createClient } from '@/lib/supabase/server';
import { LIMITS, uploadOrgKey, uploadUserKey } from '@/lib/throttle';
import * as priv from '@/server/privileged';
import { isMediaKind } from '@/server/services/listing-media';
import { scanForUpload, scannerConfigured } from '@/server/scanner';
import { getMfaStatus } from '@/server/services/mfa';
import { getRolePermissions, listMyMemberships } from '@/server/services/orgs';
import { jsonFail, jsonOk } from '@/server/services/p5-http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };
const kindOf = (v: unknown) => (isMediaKind(v) ? v : null);

/** Same order of checks as the other upload routes: same origin, session, membership with business:edit (and MFA where the role needs it). */
async function editor(request: NextRequest, context: Context) {
  if (!isSameOriginRequest(request.headers, request.url)) return { fail: jsonFail('forbidden') };
  const { id: orgId } = await context.params;
  if (!uuidSchema.safeParse(orgId).success) return { fail: jsonFail('not_found') };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return { fail: jsonFail('unauthenticated') };
  const mine = (await listMyMemberships(supabase, user.id)).find((m) => m.org.id === orgId);
  if (!mine || mine.org.type !== 'business' || !(await getRolePermissions(supabase, mine.role)).has('business:edit')) return { fail: jsonFail('forbidden') };
  if (requiresMfa(mine.role, mine.org.type) && (await getMfaStatus(supabase)).currentLevel !== 'aal2') return { fail: jsonFail('forbidden') };
  return { supabase, user, orgId };
}

/**
 * POST multipart/form-data: `kind` (logo, banner or gallery_1 to gallery_6), `file` (png, jpeg or webp, at most 5 MiB). Metadata is stripped before hashing and
 * scanning. Nothing is stored unless the scan is clean. The image stays private until the listing is approved again.
 */
export async function POST(request: NextRequest, context: Context) {
  try {
    const who = await editor(request, context);
    if ('fail' in who) return who.fail;
    if (!scannerConfigured()) return jsonFail('scanner_unavailable', 503);
    const verdict = contentLengthVerdict(request.headers, MAX_IMAGE_BYTES);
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
    const kind = kindOf(form.get('kind'));
    const file = form.get('file');
    if (!kind) return jsonFail('invalid_data');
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

    const path = `listings/${who.orgId}/${crypto.randomUUID()}.${v.storageExt}`;
    if (!(await priv.uploadToBucket(priv.LISTING_BUCKET, path, stripped.bytes, v.mime)).ok) return jsonFail('upload_failed');
    const r = await priv.registerListingMedia({
      orgId: who.orgId, userId: who.user.id, kind, mime: v.mime, size: stripped.bytes.length,
      sha256: createHash('sha256').update(stripped.bytes).digest('hex'), storagePath: path,
    });
    if (!r.ok) {
      await priv.deleteFromBucket(priv.LISTING_BUCKET, path);
      return jsonFail(mapRpcError(r.error));
    }
    if (r.replacedPath) await priv.deleteFromBucket(priv.LISTING_BUCKET, r.replacedPath);
    return jsonOk({ id: r.id }, 201);
  } catch {
    return jsonFail('internal');
  }
}

/** DELETE ?kind=logo|banner|gallery_1..6: discards a waiting upload, or marks the live image for removal at the next approval. */
export async function DELETE(request: NextRequest, context: Context) {
  try {
    const who = await editor(request, context);
    if ('fail' in who) return who.fail;
    const kind = kindOf(request.nextUrl.searchParams.get('kind'));
    if (!kind) return jsonFail('invalid_data');
    const { data, error } = await who.supabase.rpc('remove_listing_media', { p_org: who.orgId, p_kind: kind });
    if (error) return jsonFail(mapRpcError(error));
    const replaced = (data as { replaced_path: string | null }).replaced_path;
    if (replaced) await priv.deleteFromBucket(priv.LISTING_BUCKET, replaced);
    return jsonOk({}, 200);
  } catch {
    return jsonFail('internal');
  }
}
