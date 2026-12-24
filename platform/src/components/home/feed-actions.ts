'use server';

import type { FollowState } from '@/lib/posts';
import { createClient } from '@/lib/supabase/server';
import { getBusinessFollow } from '@/server/services/posts';

/** Follow state of the businesses on one page of the Home feed, asked once per business. A business that could not be read is left out. */
export async function loadFollowsAction(slugs: string[]): Promise<Record<string, FollowState>> {
  if (!Array.isArray(slugs) || slugs.length > 10 || !slugs.every((s) => typeof s === 'string' && /^[a-z0-9-]{3,80}$/.test(s))) return {};
  const db = await createClient();
  const found = await Promise.all([...new Set(slugs)].map(async (slug) => [slug, await getBusinessFollow(db, slug)] as const));
  return Object.fromEntries(found.flatMap(([slug, r]) => (r.ok ? [[slug, r.data]] : [])));
}
