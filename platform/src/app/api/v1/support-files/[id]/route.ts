import type { NextRequest } from 'next/server';
import { isSameOriginRequest } from '@/lib/http-safety';
import { uuidSchema } from '@/lib/schemas';
import { createClient } from '@/lib/supabase/server';
import * as priv from '@/server/privileged';
import { jsonFail, jsonOk } from '@/server/services/p5-http';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** A file on a ticket: for the reporter and support staff, only after a clean scan. The browser is sent to a link that works for five minutes. */
export async function GET(request: NextRequest, context: Context) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return jsonFail('not_found');
  const { data, error } = await (await createClient()).rpc('support_file_access', { p_file: id });
  if (error || !data) return jsonFail('not_found');
  const f = data as { storage_path: string; file_name: string; kind: string; mime_type: string };
  const download = request.nextUrl.searchParams.get('dl') === '1' || (f.kind === 'document' && f.mime_type !== 'application/pdf');
  const url = await priv.signedObjectUrl(priv.SUPPORT_BUCKET, f.storage_path, 300, download ? f.file_name : undefined);
  if (!url) return jsonFail('not_found');
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'private, no-store' } });
}

/** Removes an uploaded file that has not been sent yet. The sweep deletes the stored object. */
export async function DELETE(request: NextRequest, context: Context) {
  if (!isSameOriginRequest(request.headers, request.url)) return jsonFail('forbidden');
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return jsonFail('not_found');
  const { error } = await (await createClient()).rpc('support_discard_file', { p_file: id });
  return error ? jsonFail('internal') : jsonOk({}, 200);
}
