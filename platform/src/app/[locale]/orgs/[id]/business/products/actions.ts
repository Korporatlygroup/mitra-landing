'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { failure, success, type FormState } from '@/lib/form-state';
import { OTHER_CATEGORY } from '@/lib/category';
import { localeSchema, uuidSchema } from '@/lib/schemas';
import { actionUser } from '@/server/action-user';
import { archiveProduct, PRODUCT_HALAL, PRODUCT_UNITS, saveProduct, submitProduct } from '@/server/services/biz-products';
import { PRODUCT_AVAILABILITY } from '@/server/services/biz-products-types';
import { arrangeProductPhotos, reorderBizProducts } from '@/server/services/market';

const schema = z.object({
  locale: localeSchema,
  orgId: uuidSchema,
  id: z.preprocess((v) => (v === '' || v == null ? undefined : v), uuidSchema.optional()),
  version: z.preprocess((v) => (v === '' || v == null ? undefined : Number(v)), z.number().int().min(1).optional()),
  kind: z.enum(['product', 'service', 'project']),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  price: z.string().trim().max(20).optional(),
  unit: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.enum(PRODUCT_UNITS).optional()),
  minOrder: z.preprocess((v) => (v === '' || v == null ? undefined : Number(v)), z.number().int().min(1).max(1_000_000).optional()),
  askQuote: z.preprocess((v) => v === 'on', z.boolean()),
  categorySlug: z.string().regex(/^([a-z0-9-]{2,40})?$/).default(''),
  categoryOther: z.string().trim().max(80).default(''),
  halalStatus: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.enum(PRODUCT_HALAL).default('not_specified')),
  priceFrom: z.preprocess((v) => v === 'on', z.boolean()),
  availability: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.enum(PRODUCT_AVAILABILITY).optional()),
  leadTime: z.preprocess((v) => (v === '' || v == null ? undefined : Number(v)), z.number().int().min(0).max(365).optional()),
  deliveryNote: z.string().trim().max(200).optional(),
  projectDate: z.string().regex(/^([0-9]{4}-[0-9]{2}(-[0-9]{2})?)?$/).optional(),
  intent: z.enum(['draft', 'submit']),
});

/** Specification rows arrive as parallel specLabel / specValue fields; the database drops an empty row. */
function specsOf(f: FormData): { label: string; value: string }[] {
  const labels = f.getAll('specLabel').map(String);
  const values = f.getAll('specValue').map(String);
  return labels.map((label, i) => ({ label, value: values[i] ?? '' })).slice(0, 12);
}

/** Save a product or service as a draft, or save and send it for MITRA review. */
export async function saveProductAction(_prev: FormState, f: FormData): Promise<FormState> {
  const raw = Object.fromEntries([...f.entries()].filter(([k, v]) => typeof v === 'string' && k !== 'specLabel' && k !== 'specValue'));
  const p = schema.safeParse(raw);
  if (!p.success) return failure('invalid_input', { name: String(raw.name ?? ''), description: String(raw.description ?? ''), price: String(raw.price ?? '') });
  const d = p.data;
  // New items say what they are; items saved before categories existed stay editable without one.
  if (!d.id && !d.categorySlug) return failure('category_required');
  if (d.categorySlug === OTHER_CATEGORY && d.categoryOther.length < 2) return failure('category_other_required');
  let cents: number | null = null;
  if (!d.askQuote && d.price) {
    const n = Number(d.price.replace(/,/g, ''));
    if (!Number.isFinite(n) || n < 0 || n > 1_000_000) return failure('invalid_input');
    cents = Math.round(n * 100);
  }
  if (d.intent === 'submit' && d.kind !== 'project' && !d.askQuote && cents === null) return failure('price_required');
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  const saved = await saveProduct(
    supabase,
    d.orgId,
    d.id ?? null,
    { category_slug: d.categorySlug, category_other: d.categoryOther, halal_status: d.halalStatus, kind: d.kind, name: d.name, description: d.description ?? '', price_cents: cents, unit: d.unit ?? '', min_order: d.minOrder ?? '', ask_for_quote: d.askQuote, price_from: d.priceFrom && !d.askQuote, availability: d.availability ?? '', lead_time_days: d.leadTime ?? '', delivery_note: d.deliveryNote ?? '', specs: specsOf(f), project_date: d.projectDate ?? '' },
    d.version ?? null,
  );
  if (!saved.ok) return failure(saved.errorKey);
  let sentVersion: number | null = null;
  let held = false; // an item INOK took down waits for their check instead of publishing
  if (d.intent === 'submit') {
    const sent = await submitProduct(supabase, d.orgId, saved.data.id, saved.data.version);
    if (!sent.ok) return failure(sent.errorKey);
    sentVersion = sent.data.version;
    held = sent.data.status !== 'live';
  }
  revalidatePath(`/${d.locale}/orgs/${d.orgId}/business`, 'layout');
  return success(d.intent !== 'submit' ? 'biz2.products.saved' : held ? 'biz2.products.held' : 'biz2.products.submitted', { id: saved.data.id, version: String(sentVersion ?? saved.data.version) });
}

export async function archiveProductAction(_prev: FormState, f: FormData): Promise<FormState> {
  const orgId = uuidSchema.safeParse(f.get('orgId'));
  const id = uuidSchema.safeParse(f.get('id'));
  const locale = localeSchema.catch('en').parse(f.get('locale'));
  if (!orgId.success || !id.success) return failure('invalid_input');
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  const r = await archiveProduct(supabase, orgId.data, id.data);
  if (!r.ok) return failure(r.errorKey);
  revalidatePath(`/${locale}/orgs/${orgId.data}/business`, 'layout');
  return success('biz2.products.removed');
}

/** Publishes a saved draft (from Manage listings and the products table). An item INOK took down is sent to them for a check instead. */
export async function submitProductAction(_prev: FormState, f: FormData): Promise<FormState> {
  const orgId = uuidSchema.safeParse(f.get('orgId'));
  const id = uuidSchema.safeParse(f.get('id'));
  const version = z.coerce.number().int().min(1).safeParse(f.get('version'));
  const locale = localeSchema.catch('en').parse(f.get('locale'));
  if (!orgId.success || !id.success || !version.success) return failure('invalid_input');
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  const r = await submitProduct(supabase, orgId.data, id.data, version.data);
  if (!r.ok) return failure(r.errorKey);
  revalidatePath(`/${locale}/orgs/${orgId.data}/business`, 'layout');
  return success(r.data.status === 'live' ? 'biz2.products.submitted' : 'biz2.products.held');
}

const arrangeSchema = z.object({
  orgId: uuidSchema,
  productId: uuidSchema,
  items: z.array(z.object({ id: uuidSchema, alt: z.string().trim().max(160).nullable(), cover: z.boolean() })).max(8),
});

/** Photo order, cover and descriptions of one item (every photo is named, in the wanted order). Answers the item's new version. */
export async function arrangeProductPhotosAction(input: z.input<typeof arrangeSchema>): Promise<{ ok: true; version: number } | { ok: false; errorKey: string }> {
  const p = arrangeSchema.safeParse(input);
  if (!p.success) return { ok: false, errorKey: 'invalid_data' };
  const { supabase, user } = await actionUser();
  if (!user) return { ok: false, errorKey: 'unauthenticated' };
  const r = await arrangeProductPhotos(supabase, p.data.orgId, p.data.productId, p.data.items.map((i) => ({ ...i, alt: i.alt || null })));
  return r.ok ? { ok: true, version: r.data.version } : { ok: false, errorKey: r.errorKey };
}

const reorderSchema = z.object({ locale: localeSchema, orgId: uuidSchema, ids: z.array(uuidSchema).min(1).max(200) });

/** The owner's display order of products, services and recent work on the public page. No review is needed to change an order. */
export async function reorderProductsAction(input: z.input<typeof reorderSchema>): Promise<{ ok: boolean; errorKey?: string }> {
  const p = reorderSchema.safeParse(input);
  if (!p.success) return { ok: false, errorKey: 'invalid_data' };
  const { supabase, user } = await actionUser();
  if (!user) return { ok: false, errorKey: 'unauthenticated' };
  const r = await reorderBizProducts(supabase, p.data.orgId, p.data.ids);
  if (!r.ok) return { ok: false, errorKey: r.errorKey };
  revalidatePath(`/${p.data.locale}/orgs/${p.data.orgId}/business`, 'layout');
  return { ok: true };
}
