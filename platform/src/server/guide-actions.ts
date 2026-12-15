'use server';

import { z } from 'zod';
import { actionUser } from '@/server/action-user';
import { setGuideProgress } from '@/server/services/guides';

const schema = z.object({
  guide: z.string().regex(/^[a-z0-9-]{2,60}$/),
  org: z.uuid().nullable(),
  version: z.number().int().min(1).max(1000),
  status: z.enum(['dismissed', 'started', 'skipped', 'completed']),
  step: z.number().int().min(0).max(50),
});

/** Remembers the welcome answer or tour progress. Convenience only: failures are silent and never block the page. */
export async function saveGuideProgressAction(input: z.infer<typeof schema>): Promise<boolean> {
  const p = schema.safeParse(input);
  if (!p.success) return false;
  const { supabase, user } = await actionUser();
  if (!user) return false;
  const r = await setGuideProgress(supabase, p.data);
  return !r.error;
}
