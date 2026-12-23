/**
 * Message attachments: the rules both the browser and the server apply. No dependencies, so it is safe to import in client components.
 * The browser uses it to refuse a file early with a friendly message; the server repeats every check on the bytes it receives
 * (`attachment-validate.ts`), because a browser check is a convenience and never a control.
 *
 * Limits and why:
 *  - 10 MB per file: the same limit as verification evidence and sourcing documents; a phone photo is brought under it in the browser.
 *  - 5 files per message: enough for a quotation request (photos, drawing, brief) and keeps one message readable.
 *  - Allow-list, not a block-list: photos (JPG, PNG, WebP), PDF, Word, Excel, PowerPoint, plain text and CSV. Nothing that can run
 *    (programs, scripts, HTML, SVG) and no archives, because their content cannot be checked by the scanner as reliably as a document.
 */

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_MESSAGE = 5;
/** A phone photo can be 12 MB or more; it is shrunk in the browser first, so the pre-shrink limit is higher. The shrunk file must still fit MAX_ATTACHMENT_BYTES. */
export const MAX_IMAGE_INPUT_BYTES = 40 * 1024 * 1024;
/** The longest side of a photo after it is shrunk in the browser. Large enough to read a drawing, small enough for a slow network. */
export const IMAGE_MAX_SIDE = 2048;
/** Photos below this size keep their original bytes (re-encoding would only lose quality). */
export const IMAGE_KEEP_BELOW_BYTES = 1_500_000;

export type AttachmentKind = 'jpeg' | 'png' | 'webp' | 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'txt' | 'csv';
export type AttachmentCategory = 'image' | 'document';

export interface KindSpec {
  mime: string;
  exts: readonly string[];
  storageExt: string;
  category: AttachmentCategory;
  /** Other MIME types browsers report for the same file (for example Windows reports a CSV as an Excel file). */
  aliases?: readonly string[];
}

export const ATTACHMENT_KINDS: Record<AttachmentKind, KindSpec> = {
  jpeg: { mime: 'image/jpeg', exts: ['jpg', 'jpeg'], storageExt: 'jpg', category: 'image' },
  png: { mime: 'image/png', exts: ['png'], storageExt: 'png', category: 'image' },
  webp: { mime: 'image/webp', exts: ['webp'], storageExt: 'webp', category: 'image' },
  pdf: { mime: 'application/pdf', exts: ['pdf'], storageExt: 'pdf', category: 'document' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', exts: ['docx'], storageExt: 'docx', category: 'document' },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', exts: ['xlsx'], storageExt: 'xlsx', category: 'document' },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', exts: ['pptx'], storageExt: 'pptx', category: 'document' },
  txt: { mime: 'text/plain', exts: ['txt'], storageExt: 'txt', category: 'document' },
  csv: { mime: 'text/csv', exts: ['csv'], storageExt: 'csv', category: 'document', aliases: ['text/plain', 'application/csv', 'application/vnd.ms-excel'] },
};

/** Every MIME type the private bucket accepts (also set on the bucket itself by the migration). */
export const ATTACHMENT_MIMES: readonly string[] = Object.values(ATTACHMENT_KINDS).map((k) => k.mime);

/** For the file pickers. The phone picker uses these to offer the right apps; the checks below still decide. */
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
export const DOCUMENT_ACCEPT = [
  'application/pdf', '.pdf', '.docx', '.xlsx', '.pptx', '.txt', '.csv',
  ATTACHMENT_KINDS.docx.mime, ATTACHMENT_KINDS.xlsx.mime, ATTACHMENT_KINDS.pptx.mime, 'text/plain', 'text/csv',
].join(',');

export const extensionOf = (fileName: string): string => (fileName.split(/[\\/]/).pop() ?? '').split('.').slice(1).pop()?.toLowerCase() ?? '';

/** The kind a file name claims (by extension), or null. */
export function kindFromExtension(fileName: string): AttachmentKind | null {
  const ext = extensionOf(fileName);
  for (const [kind, spec] of Object.entries(ATTACHMENT_KINDS) as [AttachmentKind, KindSpec][]) if (spec.exts.includes(ext)) return kind;
  return null;
}

/** A declared type is acceptable when it names the same kind, a known alias, or says nothing (many phones and drag sources leave it empty). */
export function declaredMimeFits(kind: AttachmentKind, declared: string): boolean {
  const d = declared.trim().toLowerCase();
  if (d === '' || d === 'application/octet-stream') return true;
  const spec = ATTACHMENT_KINDS[kind];
  return d === spec.mime || (spec.aliases ?? []).includes(d);
}

export type PrecheckResult = { ok: true; kind: AttachmentKind; category: AttachmentCategory } | { ok: false; errorKey: 'file_empty' | 'file_too_large' | 'file_type_not_allowed' };

/** The browser-side check of a chosen file (name, declared type and size only: the bytes are checked by the server). */
export function precheckFile(file: { name: string; type: string; size: number }): PrecheckResult {
  if (file.size === 0) return { ok: false, errorKey: 'file_empty' };
  const kind = kindFromExtension(file.name);
  if (!kind || !declaredMimeFits(kind, file.type)) return { ok: false, errorKey: 'file_type_not_allowed' };
  const category = ATTACHMENT_KINDS[kind].category;
  if (file.size > (category === 'image' ? MAX_IMAGE_INPUT_BYTES : MAX_ATTACHMENT_BYTES)) return { ok: false, errorKey: 'file_too_large' };
  return { ok: true, kind, category };
}

/** Kind of a stored attachment from its MIME type (for icons and the viewer). */
export function categoryOfMime(mime: string): AttachmentCategory {
  return mime.startsWith('image/') ? 'image' : 'document';
}

/** Short label shown on a document icon: PDF, DOCX, XLSX... */
export function extLabelOfMime(mime: string): string {
  for (const [kind, spec] of Object.entries(ATTACHMENT_KINDS) as [AttachmentKind, KindSpec][]) if (spec.mime === mime) return kind === 'jpeg' ? 'JPG' : kind.toUpperCase();
  return 'FILE';
}

/** "1.4 MB", "820 kB", in the reader's language. */
export function formatFileSize(bytes: number, locale: string): string {
  const mb = bytes / (1024 * 1024);
  const [value, unit] = mb >= 1 ? [mb, 'megabyte'] : [Math.max(bytes / 1024, 0.1), 'kilobyte'];
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: value >= 100 ? 0 : 1 }).format(value);
}

/** What the thread shows for one attachment. Never carries a storage path or hash. */
export interface AttachmentView {
  id: string;
  name: string;
  mime: string;
  size: number;
  status: 'clean' | 'scanning' | 'blocked' | 'replace';
  width: number | null;
  height: number | null;
}

/** Raw scan columns (as the table stores them) to the four states a reader can see. */
export function attachmentStatus(scanStatus: string, scanReason: string | null): AttachmentView['status'] {
  if (scanStatus === 'clean') return 'clean';
  if (scanStatus === 'infected') return 'blocked';
  if (scanStatus === 'failed' && scanReason && scanReason !== 'unavailable') return 'replace';
  return 'scanning';
}

export const attachmentUrl = (id: string, download = false) => `/api/v1/message-attachments/${id}${download ? '?dl=1' : ''}`;
