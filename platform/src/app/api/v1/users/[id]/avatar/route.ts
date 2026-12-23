import type { NextRequest } from 'next/server';
import { uuidSchema } from '@/lib/schemas';
import { createClient } from '@/lib/supabase/server';
import { avatarNotFound, serveAvatar } from '@/server/avatar-response';
import * as priv from '@/server/privileged';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/users/[id]/avatar: a person's profile picture, only for someone the database says may see it (the person, the members of
 * their organisations, the other side of a conversation they wrote in). Everyone else, and anyone signed out, gets 404.
 */
export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!uuidSchema.safeParse(id).success) return avatarNotFound();
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return avatarNotFound();
    const { data, error } = await supabase.rpc('get_visible_avatar', { p_user: id });
    if (error || !data) return avatarNotFound();
    return await serveAvatar(id, data, (path) => priv.downloadFromBucket(priv.LISTING_BUCKET, path));
  } catch {
    return avatarNotFound();
  }
}
