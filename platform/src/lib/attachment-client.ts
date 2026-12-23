import { IMAGE_KEEP_BELOW_BYTES, IMAGE_MAX_SIDE, MAX_ATTACHMENT_BYTES } from './attachments';

/**
 * Browser-only helpers for the composer: shrink a photo before it is sent, and send one file with progress.
 * Nothing here is a security control (the server checks every byte again); it exists so a buyer on a phone and a slow network does not wait
 * to send a 12 MB photo, and sees what is happening.
 */

/** Size after fitting inside `max` on the longest side (never enlarges). */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const k = max / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** A photo is re-encoded when its longest side is over the limit or the file is large; small, modest photos keep their original bytes. */
export function needsReencode(width: number, height: number, bytes: number): boolean {
  return Math.max(width, height) > IMAGE_MAX_SIDE || bytes > IMAGE_KEEP_BELOW_BYTES * 1.6;
}

const baseName = (name: string) => (name.split(/[\\/]/).pop() ?? 'photo').replace(/\.[^.]*$/, '') || 'photo';

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

export type PreparedImage = { file: File; width: number; height: number } | { file: null; reason: 'unreadable' | 'too_large' };

/**
 * Shrinks a photo to at most 2048 px on its longest side (JPEG stays JPEG at quality 0.85; PNG becomes WebP, or stays PNG where the browser cannot
 * write WebP) and applies the camera's rotation. Keeps the original when it is already small, or when re-encoding would make it bigger.
 * Re-encoding also drops location and camera metadata. Returns null file when the photo cannot be read, or is still over 10 MB.
 */
export async function prepareImage(file: File): Promise<PreparedImage> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // The browser cannot decode it (for example HEIC outside Safari): a small file goes on and the server decides; a big one cannot be shrunk.
    return file.size <= MAX_ATTACHMENT_BYTES ? { file, width: 0, height: 0 } : { file: null, reason: 'unreadable' };
  }
  try {
    const { width, height } = bitmap;
    if (!needsReencode(width, height, file.size)) return file.size <= MAX_ATTACHMENT_BYTES ? { file, width, height } : { file: null, reason: 'too_large' };
    const to = fitWithin(width, height, IMAGE_MAX_SIDE);
    const canvas = document.createElement('canvas');
    canvas.width = to.width;
    canvas.height = to.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file.size <= MAX_ATTACHMENT_BYTES ? { file, width, height } : { file: null, reason: 'unreadable' };
    const isJpeg = /jpe?g$/i.test(file.name) || file.type === 'image/jpeg';
    if (isJpeg) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, to.width, to.height);
    }
    ctx.drawImage(bitmap, 0, 0, to.width, to.height);
    const blob = await toBlob(canvas, isJpeg ? 'image/jpeg' : 'image/webp', isJpeg ? 0.85 : 0.92);
    if (!blob) return file.size <= MAX_ATTACHMENT_BYTES ? { file, width, height } : { file: null, reason: 'unreadable' };
    const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
    // Keep the original when it is already within the limits and the new file is not smaller.
    if (blob.size >= file.size && file.size <= MAX_ATTACHMENT_BYTES && Math.max(width, height) <= IMAGE_MAX_SIDE) return { file, width, height };
    if (blob.size > MAX_ATTACHMENT_BYTES) return { file: null, reason: 'too_large' };
    return { file: new File([blob], `${baseName(file.name)}.${ext}`, { type: blob.type, lastModified: file.lastModified }), width: to.width, height: to.height };
  } finally {
    bitmap.close();
  }
}

export type UploadedFile = { id: string; name: string; mime: string; size: number; width: number | null; height: number | null; status: 'clean' | 'scanning' };
export type UploadResult = { ok: true; file: UploadedFile } | { ok: false; errorKey: string; retryable: boolean };

/** Failures worth trying again: the connection or the server, not the file. */
const RETRYABLE = new Set(['network', 'timeout', 'upload_failed', 'internal', 'rate_limited', 'scanner_unavailable']);

/** Sends one file to the conversation's attachment endpoint. `onProgress` gets 0-100 while the bytes go out. `abort()` cancels. */
export function uploadAttachment(enquiryId: string, file: File, onProgress: (percent: number) => void): { promise: Promise<UploadResult>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<UploadResult>((resolve) => {
    const fail = (errorKey: string): void => resolve({ ok: false, errorKey, retryable: RETRYABLE.has(errorKey) });
    xhr.open('POST', `/api/v1/enquiries/${enquiryId}/attachments`);
    xhr.timeout = 5 * 60_000;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100))); };
    xhr.onerror = () => fail('network');
    xhr.ontimeout = () => fail('timeout');
    xhr.onabort = () => fail('aborted');
    xhr.onload = () => {
      let body: { ok?: boolean; errorKey?: string; id?: string; name?: string; mime?: string; size?: number; width?: number | null; height?: number | null; status?: string } | null = null;
      try { body = JSON.parse(xhr.responseText); } catch { /* a proxy page, not our JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && body?.ok && body.id) {
        resolve({ ok: true, file: { id: body.id, name: body.name ?? file.name, mime: body.mime ?? file.type, size: body.size ?? file.size, width: body.width ?? null, height: body.height ?? null, status: body.status === 'clean' ? 'clean' : 'scanning' } });
      } else fail(body?.errorKey ?? (xhr.status === 413 ? 'file_too_large' : 'upload_failed'));
    };
    const form = new FormData();
    form.append('file', file, file.name);
    xhr.send(form);
  });
  return { promise, abort: () => xhr.abort() };
}
