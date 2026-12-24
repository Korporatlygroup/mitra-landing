import type { NextRequest } from 'next/server';
import { uuidSchema } from '@/lib/schemas';
import { createClient } from '@/lib/supabase/server';
import * as priv from '@/server/privileged';
import { jsonFail } from '@/server/services/p5-http';

export const dynamic = 'force-dynamic';

/**
 * A file on a business post. The database says whether this person (or a visitor) may see it, then the browser is sent to a
 * short-lived link on the storage server, which handles video seeking. `?dl=1` downloads; documents always download.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return jsonFail('not_found');
  const db = await createClient();
  const { data, error } = await db.rpc('get_post_media_access', { p_media: id });
  if (error || !data) return jsonFail('not_found');
  const m = data as { storage_path: string; file_name: string; kind: string; mime_type: string };
  const download = request.nextUrl.searchParams.get('dl') === '1' || (m.kind === 'document' && m.mime_type !== 'application/pdf');
  const url = await priv.signedObjectUrl(priv.POST_BUCKET, m.storage_path, 300, download ? m.file_name : undefined);
  if (!url) return jsonFail('not_found');
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'private, no-store' } });
}
