'use server';

import { uuidSchema } from '@/lib/schemas';
import { actionUser } from '@/server/action-user';
import { setListingSaved } from '@/server/services/market';

/** Saves or un-saves one live listing for the signed-in person (private to them; at most 200). */
export async function saveListingAction(productId: string, saved: boolean): Promise<{ ok: true } | { ok: false; errorKey: string }> {
  const id = uuidSchema.safeParse(productId);
  if (!id.success) return { ok: false, errorKey: 'invalid_data' };
  const { supabase, user } = await actionUser();
  if (!user) return { ok: false, errorKey: 'unauthenticated' };
  const r = await setListingSaved(supabase, id.data, Boolean(saved));
  return r.ok ? { ok: true } : { ok: false, errorKey: r.errorKey };
}
