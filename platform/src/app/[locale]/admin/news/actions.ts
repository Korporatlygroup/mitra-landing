'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { failure, success, type FormState } from '@/lib/form-state';
import { localeSchema, MY_STATES, uuidSchema } from '@/lib/schemas';
import { detectImageKind, stripImage, validateImageUpload } from '@/lib/image-upload';
import { malaysiaTimeToIso, youtubeId } from '@/lib/insights';
import { MARKETS } from '@/lib/gov-relevance';
import { parseConditions } from '@/lib/conditions';
import { announceOpportunities, previewOpportunity } from '@/server/opportunity-distribution';
import { actionUser } from '@/server/action-user';
import { COVERS_BUCKET, deleteFromBucket, FILES_BUCKET, opportunityRpc, uploadToBucket } from '@/server/privileged';
import { scanBytes } from '@/server/scanner';
import { adminGetNews, adminSaveNews, adminSetNewsStatus, NEWS_CATEGORIES, adminSetNewsTags, adminInsightDetail, adminSaveInsight, adminSaveInsightExtra, adminAddMedia, adminRemoveMedia, adminResolveReport, adminSetNewsConditions, adminNewsConditions, NEWS_TAGS } from '@/server/services/news';

const schema = z.object({
  locale: localeSchema,
  id: z.preprocess((v) => (v === '' || v == null ? undefined : v), uuidSchema.optional()),
  version: z.preprocess((v) => (v === '' || v == null ? undefined : Number(v)), z.number().int().min(1).optional()),
  title: z.string().trim().min(3).max(160),
  summary: z.string().trim().min(10).max(400),
  body: z.string().trim().min(10).max(20000),
  category: z.enum(NEWS_CATEGORIES),
  language: z.enum(['en', 'ta', 'ms']),
  deadline_on: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  publish_at: z.preprocess((v) => (v === '' ? undefined : v), z.string().max(40).optional()),
  publisher: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(120).optional()),
  source_url: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(500).optional()),
  source_published_on: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  retrieved_on: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  intent: z.enum(['save', 'review', 'publish', 'draft', 'archive']),
  social_summary: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(280).optional()),
  business_slug: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().regex(/^[a-z0-9-]{2,100}$/).optional()),
  keywords: z.string().max(400).default(''),
  cover_alt: z.string().trim().max(200).default(''),
  cover_caption: z.string().trim().max(200).default(''),
  cover_credit: z.string().trim().max(160).default(''),
  video_url: z.string().trim().max(200).default(''),
  event_starts_on: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  event_ends_on: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  event_venue: z.string().trim().max(200).default(''),
  event_organiser: z.string().trim().max(120).default(''),
  event_fee: z.string().trim().max(80).default(''),
  event_url: z.string().trim().max(500).default(''),
});

// Covers are small on purpose (the plain-page body limit is 1 MB).
const MAX_COVER = 800 * 1024;

/** A picture from the form: checked by its own bytes, with camera and location metadata removed. */
type Picture = { error: string } | { error?: never; bytes: Uint8Array; ext: 'jpg' | 'png' | 'webp'; mime: string };
async function readImage(file: FormDataEntryValue | null, max: number): Promise<Picture | null> {
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > max) return { error: 'cover_too_large' as const };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = detectImageKind(bytes);
  if (!kind) return { error: 'invalid_input' as const };
  const checked = validateImageUpload({ fileName: `picture.${kind === 'jpeg' ? 'jpg' : kind}`, declaredMime: `image/${kind}`, bytes });
  if (!checked.ok) return { error: 'invalid_input' as const };
  const clean = stripImage(bytes, checked.kind);
  if (!clean.ok) return { error: 'invalid_input' as const };
  // Public pictures are only stored after a clean virus scan, like the public PDFs; with no scanner the upload is refused.
  const scan = await scanBytes(clean.bytes);
  if (scan.status !== 'clean') return { error: scan.status === 'infected' ? 'file_infected' : 'scanner_unavailable' };
  return { bytes: clean.bytes, ext: checked.storageExt as 'jpg' | 'png' | 'webp', mime: checked.mime };
}

/** Save an article and, if asked, send it for review, publish it (now or at a chosen
 * time), move it back to draft, or archive it. The database refuses publishing without the publish permission. */
export async function saveNewsPostAction(_prev: FormState, f: FormData): Promise<FormState> {
  const raw = Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === 'string'));
  const p = schema.safeParse(raw);
  if (!p.success) return failure('invalid_input', { title: String(raw.title ?? ''), summary: String(raw.summary ?? ''), body: String(raw.body ?? '') });
  const d = p.data;
  const sectors = f.getAll('sectors').map(String).filter((s) => /^[a-z0-9-]{2,40}$/.test(s));
  const states = f.getAll('states').map(String).filter((s) => (MY_STATES as readonly string[]).includes(s));
  let publishAt: string | null = null;
  if (d.publish_at) {
    publishAt = malaysiaTimeToIso(d.publish_at);
    if (!publishAt) return failure('invalid_date');
  }
  const videoId = d.video_url ? youtubeId(d.video_url) : '';
  if (videoId === null) return failure('invalid_video');
  if (d.event_url && !d.event_url.startsWith('https://')) return failure('invalid_input');
  if (d.event_ends_on && (!d.event_starts_on || d.event_ends_on < d.event_starts_on)) return failure('invalid_date');
  const conditions = parseConditions(String(f.get('conditions') ?? ''));
  if (conditions === undefined) return failure('invalid_conditions', { title: d.title, summary: d.summary, body: d.body });
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  // Checked before anything is saved, so a refused publish does not leave a duplicate draft behind. The database enforces it too.
  if (d.intent === 'publish' && (d.category === 'stories' || d.business_slug) && !f.get('consent_confirmed')) return failure('business_consent_required');
  const picked = await readImage(f.get('cover'), MAX_COVER);
  if (picked?.error !== undefined) return failure(picked.error);
  // A new picture needs a description for people who cannot see it.
  if (picked && d.cover_alt.length < 3) return failure('alt_required');
  const cover = picked;
  // The small copy the picker makes for cards; without it the cover is simply used at one size.
  const pickedSmall = cover ? await readImage(f.get('cover_small'), MAX_COVER) : null;
  const small = pickedSmall && pickedSmall.error === undefined && cover && pickedSmall.ext === cover.ext ? pickedSmall : null;
  const programmeIds = f.getAll('programme_ids').map(String).filter((v) => uuidSchema.safeParse(v).success);
  if (programmeIds.length > 5) return failure('too_many_programmes');
  // The cover being replaced or removed, so its files can be deleted afterwards.
  let oldCover = '';
  if (d.id && (cover || f.get('remove_cover'))) {
    const before = await adminGetNews(supabase, d.id);
    if (before.ok) oldCover = String((before.data as { cover_path?: string }).cover_path ?? '');
  }
  const saved = await adminSaveNews(
    supabase,
    d.id ?? null,
    { title: d.title, summary: d.summary, body: d.body, category: d.category, language: d.language, deadline_on: d.deadline_on ?? '', publish_at: publishAt ?? '', sectors, states,
      source_url: d.source_url ?? '', publisher: d.publisher ?? '', source_published_on: d.source_published_on ?? '', retrieved_on: d.retrieved_on ?? '', consent_confirmed: Boolean(f.get('consent_confirmed')) },
    d.version ?? null,
  );
  if (!saved.ok) return failure(saved.errorKey);
  // The text is saved by now. Open the saved article with the message, so a retry neither duplicates it nor hits a stale version.
  const partial = (key: string): never => {
    revalidatePath('/', 'layout');
    redirect(`/${d.locale}/admin/news/${saved.data.id}?error=${encodeURIComponent(key)}`);
  };
  // The staff check above ran first, so an upload only happens for someone allowed to edit this article.
  let coverPath: string | undefined = f.get('remove_cover') ? '' : undefined;
  if (cover) {
    const name = crypto.randomUUID();
    const path = `${name}${small ? '-w' : ''}.${cover.ext}`;
    if (!(await uploadToBucket(COVERS_BUCKET, path, cover.bytes, cover.mime)).ok) return partial('upload_failed');
    if (small && !(await uploadToBucket(COVERS_BUCKET, `${name}-s.${cover.ext}`, small.bytes, small.mime)).ok) return partial('upload_failed');
    coverPath = path;
  }
  const extra = await adminSaveInsight(supabase, saved.data.id, {
    keywords: d.keywords.split(',').map((k) => k.trim()).filter(Boolean),
    markets: f.getAll('markets').map(String).filter((m) => (MARKETS as readonly string[]).includes(m)),
    featured: Boolean(f.get('featured')),
    social_summary: d.social_summary ?? '',
    business_slug: d.business_slug ?? '',
    consent_confirmed: Boolean(f.get('consent_confirmed')),
    programme_ids: programmeIds,
    ...(coverPath === undefined ? {} : { cover_path: coverPath }),
  });
  if (!extra.ok) return partial(extra.errorKey);
  if (oldCover && coverPath !== undefined) {
    await deleteFromBucket(COVERS_BUCKET, oldCover);
    if (oldCover.includes('-w.')) await deleteFromBucket(COVERS_BUCKET, oldCover.replace('-w.', '-s.'));
  }
  const details = await adminSaveInsightExtra(supabase, saved.data.id, {
    cover_alt: d.cover_alt, cover_caption: d.cover_caption, cover_credit: d.cover_credit, video_id: videoId,
    event_starts_on: d.event_starts_on ?? '', event_ends_on: d.event_ends_on ?? '', event_venue: d.event_venue,
    event_organiser: d.event_organiser, event_fee: d.event_fee, event_url: d.event_url,
  });
  if (!details.ok) return partial(details.errorKey);
  const tagged = await adminSetNewsTags(supabase, saved.data.id, f.getAll('tags').map(String).filter((v) => (NEWS_TAGS as readonly string[]).includes(v)));
  if (!tagged.ok) return partial(tagged.errorKey);
  const matched = await adminSetNewsConditions(supabase, saved.data.id, conditions, Boolean(f.get('notify_matches')));
  if (!matched.ok) return partial(matched.errorKey);
  const status = d.intent === 'review' ? 'in_review' : d.intent === 'publish' ? 'published' : d.intent === 'draft' ? 'draft' : d.intent === 'archive' ? 'archived' : null;
  if (status) {
    const r = await adminSetNewsStatus(supabase, saved.data.id, status, status === 'published' ? publishAt : null, saved.data.version);
    if (!r.ok) return partial(r.errorKey);
  }
  // In-app notices only. A scheduled article is picked up by the cron job once it is visible.
  if (status === 'published' && f.get('notify_matches')) await announceOpportunities(opportunityRpc);
  revalidatePath('/', 'layout');
  if (!d.id) redirect(`/${d.locale}/admin/news/${saved.data.id}?saved=1`);
  return success(status ? 'news2.admin.statusDone' : 'news2.admin.saved');
}

/** Counts only. The staff check is the database's: the read below fails for anyone without the content permission. */
export async function previewMatchingAction(postId: string) {
  const { supabase, user } = await actionUser();
  if (!user || !uuidSchema.safeParse(postId).success) return null;
  const saved = await adminNewsConditions(supabase, postId);
  if (!saved.ok) return null;
  return { saved: saved.data, counts: await previewOpportunity(opportunityRpc, { sectors: saved.data.sectors, states: saved.data.states, conditions: saved.data.effective }) };
}

const MAX_DOCUMENT = 5 * 1024 * 1024;

/** Adds one picture or PDF to a saved article. */
export async function addArticleMediaAction(_prev: FormState, f: FormData): Promise<FormState> {
  const post = uuidSchema.safeParse(f.get('post'));
  const kind = f.get('kind') === 'document' ? ('document' as const) : ('image' as const);
  const text = (k: string, max: number) => String(f.get(k) ?? '').trim().slice(0, max);
  const alt = text('alt', 200);
  const label = text('label', 120);
  if (!post.success) return failure('invalid_input');
  if (kind === 'image' ? alt.length < 3 : label.length < 3) return failure(kind === 'image' ? 'alt_required' : 'label_required');
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');

  let bytes: Uint8Array;
  let ext: string;
  let mime: string;
  const bucket = kind === 'image' ? COVERS_BUCKET : FILES_BUCKET;
  if (kind === 'image') {
    const picture = await readImage(f.get('file'), MAX_COVER);
    if (!picture) return failure('invalid_input');
    if (picture.error !== undefined) return failure(picture.error);
    ({ bytes, ext, mime } = picture);
  } else {
    const file = f.get('file');
    if (!(file instanceof File) || file.size === 0) return failure('invalid_input');
    if (file.size > MAX_DOCUMENT) return failure('document_too_large');
    bytes = new Uint8Array(await file.arrayBuffer());
    if (String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') return failure('pdf_only');
    // A public download is only stored after a clean virus scan; with no scanner the upload is refused.
    const scan = await scanBytes(bytes);
    if (scan.status !== 'clean') return failure(scan.status === 'infected' ? 'file_infected' : 'scanner_unavailable');
    ext = 'pdf';
    mime = 'application/pdf';
  }
  const path = `${crypto.randomUUID()}.${ext}`;
  // The database checks who may change this article, so the row is added before the file is stored.
  const added = await adminAddMedia(supabase, post.data, { kind, path, alt, caption: text('caption', 200), credit: text('credit', 160), label });
  if (!added.ok) return failure(added.errorKey);
  if (!(await uploadToBucket(bucket, path, bytes, mime)).ok) {
    await adminRemoveMedia(supabase, post.data, added.data);
    return failure('upload_failed');
  }
  revalidatePath('/', 'layout');
  return success('news2.hubAdmin.added');
}

export async function removeArticleMediaAction(formData: FormData): Promise<void> {
  const post = uuidSchema.safeParse(formData.get('post'));
  const media = uuidSchema.safeParse(formData.get('media'));
  const { supabase, user } = await actionUser();
  if (!user || !post.success || !media.success) return;
  const r = await adminRemoveMedia(supabase, post.data, media.data);
  if (!r.ok) return;
  await deleteFromBucket(r.data.kind === 'image' ? COVERS_BUCKET : FILES_BUCKET, r.data.path);
  revalidatePath('/', 'layout');
}

export async function resolveReportAction(formData: FormData): Promise<void> {
  const report = uuidSchema.safeParse(formData.get('report'));
  const { supabase, user } = await actionUser();
  if (!user || !report.success) return;
  if ((await adminResolveReport(supabase, report.data)).ok) revalidatePath('/', 'layout');
}
