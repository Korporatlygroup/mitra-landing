import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ATTACHMENT_PATH_RE, attachmentPath, officeKind, prepareStoredBytes, validateAttachment } from '@/lib/attachment-validate';
import { MAX_ATTACHMENT_BYTES } from '@/lib/attachments';
import { crc32 } from '@/lib/upload';

const enc = (s: string) => new TextEncoder().encode(s);
const cat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const be32 = (n: number) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const le32 = (n: number) => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
const pngChunk = (type: string, data: Uint8Array) => cat(be32(data.length), enc(type), data, be32(crc32(cat(enc(type), data))));
/** A structurally valid PNG (checksums correct) of the stated size, optionally with a text chunk that carries metadata. */
const png = (w = 40, h = 30, withText = false) =>
  cat(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', cat(be32(w), be32(h), new Uint8Array([8, 2, 0, 0, 0]))),
    ...(withText ? [pngChunk('tEXt', enc('Location\u00000.0,0.0'))] : []),
    pngChunk('IDAT', new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1])), pngChunk('IEND', new Uint8Array()));
const jpeg = (w = 16, h = 16) =>
  new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0,
    0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1,
    0xff, 0xda, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0xd9]);
/** A WebP with an EXIF chunk and the EXIF flag set in VP8X. */
const webp = (withExif = true) => {
  const vp8x = cat(enc('VP8X'), le32(10), new Uint8Array([withExif ? 0x08 : 0, 0, 0, 0, 31, 0, 0, 31, 0, 0]));
  const vp8l = cat(enc('VP8L'), le32(6), new Uint8Array([0x2f, 0x1f, 0xc0, 0x07, 0, 0]));
  const exif = withExif ? cat(enc('EXIF'), le32(8), enc('GPS-DATA')) : new Uint8Array();
  const body = cat(enc('WEBP'), vp8x, vp8l, exif);
  return cat(enc('RIFF'), le32(body.length), body);
};
const pdf = (extra = '') => enc(`%PDF-1.7\n1 0 obj <</Type /Catalog ${extra}>> endobj\n%%EOF`);
const office = (parts: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)])));
const docx = () => office({ '[Content_Types].xml': '<Types/>', 'word/document.xml': '<w:document/>' });
const xlsx = () => office({ '[Content_Types].xml': '<Types/>', 'xl/workbook.xml': '<workbook/>' });
const pptx = () => office({ '[Content_Types].xml': '<Types/>', 'ppt/presentation.xml': '<p:presentation/>' });

const MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const v = (fileName: string, declaredMime: string, bytes: Uint8Array) => validateAttachment({ fileName, declaredMime, bytes });

describe('attachments the allow-list accepts', () => {
  it('photos: jpg, png and webp, with their size read from the file', () => {
    expect(v('site.jpg', 'image/jpeg', jpeg(16, 12))).toMatchObject({ ok: true, kind: 'jpeg', category: 'image', storageExt: 'jpg', width: 16, height: 12 });
    expect(v('IMG_0001.JPEG', 'image/jpeg', jpeg())).toMatchObject({ ok: true, kind: 'jpeg' });
    expect(v('plan.png', 'image/png', png(40, 30))).toMatchObject({ ok: true, kind: 'png', width: 40, height: 30 });
    expect(v('banner.webp', 'image/webp', webp())).toMatchObject({ ok: true, kind: 'webp', width: 32, height: 32 });
  });
  it('documents: pdf, docx, xlsx, pptx, txt and csv', () => {
    expect(v('quote.pdf', 'application/pdf', pdf())).toMatchObject({ ok: true, kind: 'pdf', category: 'document' });
    expect(v('brief.docx', MIME.docx, docx())).toMatchObject({ ok: true, kind: 'docx', storageExt: 'docx' });
    expect(v('prices.xlsx', MIME.xlsx, xlsx())).toMatchObject({ ok: true, kind: 'xlsx' });
    expect(v('deck.pptx', MIME.pptx, pptx())).toMatchObject({ ok: true, kind: 'pptx' });
    expect(v('notes.txt', 'text/plain', enc('Delivery to Shah Alam on Friday.\nபொருட்கள் 华美\n'))).toMatchObject({ ok: true, kind: 'txt' });
    expect(v('items.csv', 'text/csv', enc('item,qty\nbanner,4\n'))).toMatchObject({ ok: true, kind: 'csv' });
  });
  it('accepts the types real browsers report: an empty type, octet-stream, and Excel for a CSV', () => {
    expect(v('items.csv', 'application/vnd.ms-excel', enc('a,b\n1,2\n')).ok).toBe(true);
    expect(v('items.csv', '', enc('a,b\n1,2\n')).ok).toBe(true);
    expect(v('brief.docx', 'application/octet-stream', docx()).ok).toBe(true);
    expect(v('plan.png', '', png()).ok).toBe(true);
  });
  it('knows each Office format from its own parts', () => {
    expect([officeKind(docx()), officeKind(xlsx()), officeKind(pptx())]).toEqual(['docx', 'xlsx', 'pptx']);
  });
});

describe('attachments it refuses', () => {
  it('nothing, and more than 10 MB (exactly 10 MB is fine)', () => {
    expect(v('a.pdf', 'application/pdf', new Uint8Array())).toMatchObject({ ok: false, reason: 'empty', errorKey: 'file_empty' });
    const big = new Uint8Array(MAX_ATTACHMENT_BYTES + 1);
    big.set(pdf());
    expect(v('a.pdf', 'application/pdf', big)).toMatchObject({ ok: false, reason: 'too_large', errorKey: 'file_too_large' });
    const exact = new Uint8Array(MAX_ATTACHMENT_BYTES);
    exact.set(pdf());
    expect(v('a.pdf', 'application/pdf', exact).ok).toBe(true);
  });

  it.each([
    ['a program renamed .pdf', 'a.pdf', 'application/pdf', enc('MZ\x90\x00\x03\x00\x00\x00')],
    ['a program with its real name', 'setup.exe', 'application/x-msdownload', enc('MZ\x90\x00')],
    ['a script', 'run.js', 'text/javascript', enc('alert(1)')],
    ['an SVG picture (it can carry script)', 'logo.svg', 'image/svg+xml', enc('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>')],
    ['an SVG renamed .png', 'logo.png', 'image/png', enc('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['an HTML page', 'page.html', 'text/html', enc('<!doctype html><title>x</title>')],
    ['an HTML page renamed .txt', 'notes.txt', 'text/plain', enc('<!DOCTYPE html><html><body>x</body></html>')],
    ['an XML file renamed .csv', 'data.csv', 'text/csv', enc('<?xml version="1.0"?><a/>')],
    ['a shell script renamed .txt', 'notes.txt', 'text/plain', enc('#!/bin/sh\nrm -rf /\n')],
    ['an archive', 'photos.zip', 'application/zip', new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0])],
    ['a macro-enabled Word file by name', 'brief.docm', 'application/vnd.ms-word.document.macroEnabled.12', docx()],
    ['a gif', 'a.gif', 'image/gif', enc('GIF89a')],
    ['a heic photo', 'a.heic', 'image/heic', enc('\0\0\0\x18ftypheic')],
    ['a file with no extension', 'a', 'application/pdf', pdf()],
    ['a double extension ending in exe', 'a.pdf.exe', 'application/pdf', pdf()],
    ['PNG bytes named .pdf', 'a.pdf', 'application/pdf', png()],
    ['PDF bytes named .png', 'a.png', 'image/png', pdf()],
    ['a PDF named .txt', 'notes.txt', 'text/plain', pdf()],
    ['a PNG named .txt', 'notes.txt', 'text/plain', png()],
    ['a spreadsheet named .docx', 'brief.docx', MIME.docx, xlsx()],
    ['JPEG bytes declared as a PDF', 'a.jpg', 'application/pdf', jpeg()],
    ['text with a control character', 'notes.txt', 'text/plain', enc('abc\u0000def')],
    ['text that is not UTF-8', 'notes.txt', 'text/plain', new Uint8Array([0x61, 0xff, 0xfe, 0x62])],
  ])('rejects %s', (_n, fileName, declaredMime, bytes) => {
    expect(v(fileName, declaredMime, bytes)).toMatchObject({ ok: false, reason: expect.stringMatching(/bad_type|unsafe_content/) });
  });

  it('wrong file type gets the "type not allowed" message key', () => {
    expect(v('a.pdf', 'application/pdf', png())).toMatchObject({ ok: false, errorKey: 'file_type_not_allowed' });
  });

  it('a zip with an Office name but no Office parts, or with macros or embedded programs, is unsafe', () => {
    expect(v('x.docx', MIME.docx, office({ 'readme.txt': 'hi' }))).toMatchObject({ ok: false, reason: 'unsafe_content' });
    expect(v('x.docx', MIME.docx, office({ '[Content_Types].xml': '<Types/>', 'word/document.xml': '<d/>', 'word/vbaProject.bin': 'macro' }))).toMatchObject({ ok: false, reason: 'unsafe_content' });
    expect(v('x.xlsx', MIME.xlsx, office({ '[Content_Types].xml': '<Types/>', 'xl/workbook.xml': '<w/>', 'xl/embeddings/oleObject1.bin': 'ole' }))).toMatchObject({ ok: false, reason: 'unsafe_content' });
    expect(v('x.pptx', MIME.pptx, office({ '[Content_Types].xml': '<Types/>', 'ppt/presentation.xml': '<p/>', 'ppt/payload.exe': 'MZ' }))).toMatchObject({ ok: false, reason: 'unsafe_content' });
  });

  it('a truncated or damaged zip is refused, not crashed on', () => {
    expect(v('x.docx', MIME.docx, docx().subarray(0, 60))).toMatchObject({ ok: false });
  });

  it.each(['/JavaScript', '/JS', '/Launch', '/EmbeddedFile', '/OpenAction << /S /JavaScript >>'])('a PDF that carries %s is unsafe', (token) => {
    expect(v('a.pdf', 'application/pdf', pdf(token))).toMatchObject({ ok: false, reason: 'unsafe_content', errorKey: 'file_unsafe_content' });
  });

  it('a picture with an absurd pixel size (a decompression bomb) is unsafe', () => {
    expect(v('a.png', 'image/png', png(30000, 30000))).toMatchObject({ ok: false, reason: 'unsafe_content' });
    expect(v('a.png', 'image/png', png(11000, 11000))).toMatchObject({ ok: false, reason: 'unsafe_content' });
  });
});

describe('what is stored', () => {
  it('photo metadata (location, camera) is removed before storage', () => {
    const ok = v('a.png', 'image/png', png(40, 30, true));
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    const stored = prepareStoredBytes(png(40, 30, true), ok);
    expect(stored.ok).toBe(true);
    if (stored.ok) expect(new TextDecoder('latin1').decode(stored.bytes)).not.toContain('tEXt');

    const w = v('a.webp', 'image/webp', webp(true));
    if (!w.ok) throw new Error('webp rejected');
    const sw = prepareStoredBytes(webp(true), w);
    expect(sw.ok).toBe(true);
    if (sw.ok) {
      expect(new TextDecoder('latin1').decode(sw.bytes)).not.toContain('EXIF');
      expect(sw.bytes[20] & 0x08).toBe(0);
    }
  });
  it('a damaged photo is refused at storage time', () => {
    const ok = v('a.png', 'image/png', png());
    if (!ok.ok) throw new Error('png rejected');
    const damaged = png().slice();
    damaged[40] ^= 0xff;
    expect(prepareStoredBytes(damaged, ok).ok).toBe(false);
  });
  it('documents are stored as they are', () => {
    const ok = v('a.pdf', 'application/pdf', pdf());
    if (!ok.ok) throw new Error('pdf rejected');
    const b = pdf();
    expect(prepareStoredBytes(b, ok)).toEqual({ ok: true, bytes: b });
  });
  it('the object path keeps each conversation in its own folder and never uses the file name', () => {
    const e = '3f2c9a1e-5b7d-4c3a-9d1e-0a1b2c3d4e5f';
    const p = attachmentPath(e, '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d', 'png');
    expect(p).toBe(`enq/${e}/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d.png`);
    expect(ATTACHMENT_PATH_RE.test(p)).toBe(true);
    expect(ATTACHMENT_PATH_RE.test(`enq/${e}/../x.png`)).toBe(false);
    expect(ATTACHMENT_PATH_RE.test(`enq/${e}/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d.exe`)).toBe(false);
    expect(ATTACHMENT_PATH_RE.test(`sourcing/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d.pdf`)).toBe(false);
  });
});
