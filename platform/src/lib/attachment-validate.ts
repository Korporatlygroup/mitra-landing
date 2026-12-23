import { unzipSync } from 'fflate';
import { ATTACHMENT_KINDS, MAX_ATTACHMENT_BYTES, declaredMimeFits, kindFromExtension, type AttachmentCategory, type AttachmentKind } from './attachments';
import { MAX_IMAGE_PIXELS, MAX_IMAGE_SIDE, detectImageKind, imageSize, stripImage, type ImageKind } from './image-upload';
import { pdfHasRiskyTokens, type StripResult } from './upload';

/**
 * Server-side checks for a message attachment. The file's own bytes decide what it is; the extension and the type the browser declared
 * must agree with them. Pure (no network, no storage), so every rule is unit-tested.
 * Order: size, type by magic bytes, extension and declared type agree, kind-specific content rules, metadata stripping.
 * The antivirus scan comes after this and is the real control for malicious content; these rules keep out what must never be stored at all.
 */

export type AttachmentReject = 'empty' | 'too_large' | 'bad_type' | 'unsafe_content';
export const ATTACHMENT_REJECT_KEY: Record<AttachmentReject, string> = {
  empty: 'file_empty',
  too_large: 'file_too_large',
  bad_type: 'file_type_not_allowed',
  unsafe_content: 'file_unsafe_content',
};

export type AttachmentValidation =
  | { ok: true; kind: AttachmentKind; mime: string; storageExt: string; category: AttachmentCategory; width: number | null; height: number | null }
  | { ok: false; reason: AttachmentReject; errorKey: string };

const reject = (reason: AttachmentReject): AttachmentValidation => ({ ok: false, reason, errorKey: ATTACHMENT_REJECT_KEY[reason] });

const startsWith = (b: Uint8Array, sig: readonly number[]) => b.length >= sig.length && sig.every((v, i) => b[i] === v);
const PDF_SIG = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const ZIP_SIG = [0x50, 0x4b, 0x03, 0x04]; // PK\3\4

/** Most entries and most unpacked bytes an Office file may declare (a zip bomb check that never unpacks anything). */
const MAX_ZIP_ENTRIES = 5000;
const MAX_ZIP_UNPACKED = 500 * 1024 * 1024;
/** Parts that make an Office file able to run code or carry another program. */
const ZIP_FORBIDDEN = /(?:^|\/)vbaProject\.bin$|(?:^|\/)embeddings\/|(?:^|\/)activeX\/|\.(?:exe|dll|js|vbs|bat|cmd|scr|jar|ps1|msi|com|lnk)$/i;

/** Which Office format a zip is, read from the names in its directory. Null when it is not a plain Word, Excel or PowerPoint file. */
export function officeKind(bytes: Uint8Array): 'docx' | 'xlsx' | 'pptx' | null {
  const names: string[] = [];
  let unpacked = 0;
  try {
    // The filter sees each entry's name and size from the zip directory; returning false means nothing is ever decompressed.
    unzipSync(bytes, {
      filter: (f) => {
        names.push(f.name);
        unpacked += f.originalSize;
        if (names.length > MAX_ZIP_ENTRIES) throw new Error('too_many_entries');
        return false;
      },
    });
  } catch {
    return null;
  }
  if (unpacked > MAX_ZIP_UNPACKED || !names.includes('[Content_Types].xml')) return null;
  if (names.some((n) => ZIP_FORBIDDEN.test(n) || n.startsWith('/') || n.split('/').includes('..') || n.includes('\\'))) return null;
  if (names.includes('word/document.xml')) return 'docx';
  if (names.includes('xl/workbook.xml')) return 'xlsx';
  if (names.includes('ppt/presentation.xml')) return 'pptx';
  return null;
}

// Control characters except tab, line feed, carriage return and form feed.
const TEXT_CONTROL = /[\u0000-\u0008\u000B\u000E-\u001F\u007F]/;
const MARKUP_START = /^(?:<!doctype|<html|<head|<body|<\?xml|<svg|<script|<\?php|#!|<%)/i;

/** Plain text: valid UTF-8, no control characters, and it must not be markup or a script saved under a text name. */
export function looksLikePlainText(bytes: Uint8Array): boolean {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return false;
  }
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  if (TEXT_CONTROL.test(body)) return false;
  return !MARKUP_START.test(body.slice(0, 64).trimStart());
}

export interface ValidateInput { fileName: string; declaredMime: string; bytes: Uint8Array }

export function validateAttachment({ fileName, declaredMime, bytes }: ValidateInput): AttachmentValidation {
  if (bytes.length === 0) return reject('empty');
  if (bytes.length > MAX_ATTACHMENT_BYTES) return reject('too_large');

  const claimed = kindFromExtension(fileName);
  if (!claimed) return reject('bad_type');

  // What the bytes say they are.
  let actual: AttachmentKind | null = null;
  let width: number | null = null;
  let height: number | null = null;
  const image: ImageKind | null = detectImageKind(bytes);
  if (image) {
    actual = image;
    const size = imageSize(bytes, image);
    if (!size || size.width < 1 || size.height < 1 || size.width > MAX_IMAGE_SIDE || size.height > MAX_IMAGE_SIDE || size.width * size.height > MAX_IMAGE_PIXELS) return reject('unsafe_content');
    width = size.width;
    height = size.height;
  } else if (startsWith(bytes, PDF_SIG)) actual = 'pdf';
  else if (startsWith(bytes, ZIP_SIG)) {
    const office = officeKind(bytes);
    if (!office) return reject(claimed === 'docx' || claimed === 'xlsx' || claimed === 'pptx' ? 'unsafe_content' : 'bad_type');
    actual = office;
  } else if (claimed === 'txt' || claimed === 'csv') {
    if (!looksLikePlainText(bytes)) return reject('bad_type');
    actual = claimed;
  }
  if (!actual || actual !== claimed) return reject('bad_type');
  if (!declaredMimeFits(actual, declaredMime)) return reject('bad_type');

  if (actual === 'pdf' && pdfHasRiskyTokens(bytes)) return reject('unsafe_content');

  const spec = ATTACHMENT_KINDS[actual];
  return { ok: true, kind: actual, mime: spec.mime, storageExt: spec.storageExt, category: spec.category, width, height };
}

/** Removes location and camera metadata from a photo before it is hashed, scanned and stored. Other kinds are stored as they are. */
export function prepareStoredBytes(bytes: Uint8Array, v: Extract<AttachmentValidation, { ok: true }>): StripResult {
  if (v.category !== 'image') return { ok: true, bytes };
  return stripImage(bytes, v.kind as ImageKind);
}

/** Object path in the private bucket: one folder per conversation, a random name, an extension from the validated kind (never the file name). */
export const attachmentPath = (enquiryId: string, id: string, ext: string) => `enq/${enquiryId}/${id}.${ext}`;
export const ATTACHMENT_PATH_RE = /^enq\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp|pdf|docx|xlsx|pptx|txt|csv)$/;
