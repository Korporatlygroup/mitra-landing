'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { DIAGNOSTIC_KEYS, SUPPORT_AREAS, SUPPORT_KINDS, SUPPORT_LIMITS } from '@/lib/support';
import { uuidSchema } from '@/lib/schemas';
import { actionUser } from '@/server/action-user';
import { replyToTicket, submitTicket } from '@/server/services/support';

const filesSchema = z.array(uuidSchema).max(SUPPORT_LIMITS.files);
const ticketSchema = z.object({
  client_key: uuidSchema,
  kind: z.enum(SUPPORT_KINDS),
  area: z.enum(SUPPORT_AREAS),
  subject: z.string().max(1000),
  description: z.string().max(20000),
  steps: z.string().max(20000),
  org_id: uuidSchema.nullable(),
  files: filesSchema,
  diagnostics: z.partialRecord(z.enum(DIAGNOSTIC_KEYS), z.string().max(300)).nullable(),
});

export type SubmitResult = { ok: true; id: string } | { ok: false; errorKey: string };

/** Saves a report. The database saves it together with its two emails, checks every field again and limits how many can be sent. */
export async function submitTicketAction(input: unknown): Promise<SubmitResult> {
  const p = ticketSchema.safeParse(input);
  if (!p.success) return { ok: false, errorKey: p.error.issues[0]?.path[0] === 'area' ? 'support_area_required' : 'invalid_input' };
  const { supabase, user } = await actionUser();
  if (!user) return { ok: false, errorKey: 'unauthenticated' };
  const r = await submitTicket(supabase, p.data);
  if (!r.ok) return r;
  revalidatePath('/', 'layout');
  return { ok: true, id: r.data.id };
}

const replySchema = z.object({ ticket: uuidSchema, body: z.string().max(20000), files: filesSchema, reopen: z.boolean() });

export async function replyTicketAction(input: unknown): Promise<{ ok: true } | { ok: false; errorKey: string }> {
  const p = replySchema.safeParse(input);
  if (!p.success) return { ok: false, errorKey: 'invalid_input' };
  const { supabase, user } = await actionUser();
  if (!user) return { ok: false, errorKey: 'unauthenticated' };
  const r = await replyToTicket(supabase, p.data.ticket, p.data.body, p.data.files, p.data.reopen);
  if (!r.ok) return r;
  revalidatePath('/', 'layout');
  return { ok: true };
}
