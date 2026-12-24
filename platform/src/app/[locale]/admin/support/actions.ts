'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { parseForm } from '@/lib/form';
import { failure, success, type FormState } from '@/lib/form-state';
import { uuidSchema } from '@/lib/schemas';
import { SUPPORT_PRIORITIES, SUPPORT_STATUSES } from '@/lib/support';
import { actionUser } from '@/server/action-user';
import { adminRetryEmail, adminTicketMessage, adminUpdateTicket } from '@/server/services/support';

const updateSchema = z.object({
  id: uuidSchema,
  status: z.enum(SUPPORT_STATUSES, 'invalid_input'),
  priority: z.enum(SUPPORT_PRIORITIES, 'invalid_input'),
  assigned_to: z.union([z.literal(''), uuidSchema]),
});

export async function updateTicketAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = parseForm(updateSchema, formData);
  if (!p.ok) return failure(p.errorKey, p.values);
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  const { id, ...changes } = p.data;
  const r = await adminUpdateTicket(supabase, id, changes);
  if (!r.ok) return failure(r.errorKey);
  revalidatePath('/', 'layout');
  return success('supportAdmin.saved');
}

const messageSchema = z.object({
  id: uuidSchema,
  mode: z.enum(['reply', 'note'], 'invalid_input'),
  body: z.string().max(20000, 'invalid_input'),
  status: z.union([z.literal(''), z.enum(SUPPORT_STATUSES)]).optional(),
});

export async function ticketMessageAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = parseForm(messageSchema, formData);
  if (!p.ok) return failure(p.errorKey, p.values);
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  const note = p.data.mode === 'note';
  const r = await adminTicketMessage(supabase, p.data.id, p.data.body, note, note ? null : p.data.status || null);
  if (!r.ok) return failure(r.errorKey, { body: p.data.body });
  revalidatePath('/', 'layout');
  return success(note ? 'supportAdmin.noteSaved' : 'supportAdmin.replySent');
}

export async function retryEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = parseForm(z.object({ id: uuidSchema }), formData);
  if (!p.ok) return failure(p.errorKey);
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  const r = await adminRetryEmail(supabase, p.data.id);
  if (!r.ok) return failure(r.errorKey);
  revalidatePath('/', 'layout');
  return success('supportAdmin.retried');
}
