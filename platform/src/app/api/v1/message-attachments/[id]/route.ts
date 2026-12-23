import type { NextRequest } from 'next/server';
import { ATTACHMENT_PATH_RE } from '@/lib/attachment-validate';
import { ATTACHMENT_MIMES } from '@/lib/attachments';
import { mapRpcError } from '@/lib/errors';
import { isSameOriginRequest } from '@/lib/http-safety';
import { uuidSchema } from '@/lib/schemas';
import { createClient } from '@/lib/supabase/server';
import { sanitizeFileName } from '@/lib/upload';
import * as priv from '@/server/privileged';
import { jsonFail, jsonOk } from '@/server/services/p5-http';

export const dynamic = 'force-dynamic';

/** The signed link lives for one minute: long enough for the browser to start the download or draw the picture, too short to share. */
const LINK_SECONDS = 60;
/** One identical answer for every failure (missing, removed, not yet scanned, blocked, not your conversation). */
const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Type': 'text/plain; charset=utf-8' } });

/**
 * GET /api/v1/message-attachments/[id]          a photo, drawn in the page (the browser follows the redirect)
 * GET /api/v1/message-attachments/[id]?dl=1     any file, saved under its own name
 *
 * The database (with the caller's own session) decides: only a member of the conversation, only a file that was sent and has been scanned clean.
 * Only then does the server sign a link that expires after a minute and redirect to it. There is no permanent link anywhere: the link in the
 * page is this address, which asks the database again every time, so a person removed from the conversation loses access at once.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) return notFound();
    const supabase = await createClient();
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return notFound();
    const { data, error } = await supabase.rpc('get_message_attachment_access', { p_id: id });
    if (error || !data) return notFound();
    const access = data as { storage_path: string; mime_type: string; display_name: string };
    if (!ATTACHMENT_PATH_RE.test(access.storage_path) || !ATTACHMENT_MIMES.includes(access.mime_type)) return notFound();
    // Only photos are ever shown in the page; everything else is a download.
    const download = request.nextUrl.searchParams.get('dl') === '1' || !access.mime_type.startsWith('image/');
    const url = await priv.signedObjectUrl(priv.MESSAGE_BUCKET, access.storage_path, LINK_SECONDS, download ? sanitizeFileName(access.display_name) : undefined);
    if (!url) return notFound();
    return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
  } catch {
    return notFound();
  }
}

/** DELETE /api/v1/message-attachments/[id]   takes back a file that was uploaded but not yet sent (only its uploader); the object is removed by the sweep. */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    if (!isSameOriginRequest(request.headers, request.url)) return jsonFail('forbidden');
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) return jsonFail('not_found');
    const supabase = await createClient();
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return jsonFail('unauthenticated');
    const { error } = await supabase.rpc('remove_staged_message_attachment', { p_id: id });
    if (error) return jsonFail(error.code === 'PT404' ? 'not_found' : mapRpcError(error));
    return jsonOk({});
  } catch {
    return jsonFail('internal');
  }
}
