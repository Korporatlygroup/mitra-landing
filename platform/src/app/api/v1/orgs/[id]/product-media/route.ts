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
import { scanForUpload, scannerConfigured } from '@/server/scanner';
import { getMfaStatus } from '@/server/services/mfa';
import { getRolePermissions, listMyMemberships } from '@/server/services/orgs';
import { jsonFail, jsonOk } from '@/server/services/p5-http';
import { removeProductPhoto } from '@/server/services/market';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };

/** Same order of checks as the listing-media route: same origin, session, membership with business:edit (and MFA where the role needs it). */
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
 * POST multipart/form-data: `productId`, `file` (png, jpeg or webp, at most 5 MiB), `alt` (optional, up to 160 characters). Metadata is stripped before
 * hashing and scanning. Nothing is stored unless the scan is clean. The photo is private until INOK approves the item; adding one sends the item back to draft.
 * Answers `{ ok: true, id, version }`.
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
    const productId = uuidSchema.safeParse(form.get('productId'));
    const file = form.get('file');
    if (!productId.success) return jsonFail('invalid_data');
    if (!(file instanceof File) || file.size === 0) return jsonFail('file_empty');
    if (file.size > MAX_IMAGE_BYTES) return jsonFail('file_too_large');
    const altRaw = form.get('alt');
    const alt = typeof altRaw === 'string' && altRaw.trim() !== '' ? altRaw.trim().slice(0, 160) : null;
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
    const r = await priv.registerBizProductMedia({
      orgId: who.orgId, userId: who.user.id, productId: productId.data, mime: v.mime, size: stripped.bytes.length,
      sha256: createHash('sha256').update(stripped.bytes).digest('hex'), storagePath: path, alt,
    });
    if (!r.ok) {
      await priv.deleteFromBucket(priv.LISTING_BUCKET, path);
      return jsonFail(mapRpcError(r.error));
    }
    return jsonOk({ id: r.id, version: r.version }, 201);
  } catch {
    return jsonFail('internal');
  }
}

/** DELETE ?product=<id>&media=<id>: removes one photo (no new review is needed to take a photo away). Answers `{ ok: true, version }`. */
export async function DELETE(request: NextRequest, context: Context) {
  try {
    const who = await editor(request, context);
    if ('fail' in who) return who.fail;
    const product = uuidSchema.safeParse(request.nextUrl.searchParams.get('product'));
    const media = uuidSchema.safeParse(request.nextUrl.searchParams.get('media'));
    if (!product.success || !media.success) return jsonFail('invalid_data');
    const r = await removeProductPhoto(who.supabase, who.orgId, product.data, media.data);
    if (!r.ok) return jsonFail(r.errorKey);
    if (r.data.replaced_path) await priv.deleteFromBucket(priv.LISTING_BUCKET, r.data.replaced_path);
    return jsonOk({ version: r.data.version }, 200);
  } catch {
    return jsonFail('internal');
  }
}
