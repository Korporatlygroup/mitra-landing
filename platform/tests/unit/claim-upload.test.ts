import { describe, expect, it } from 'vitest';
import { crc32, MAX_UPLOAD_BYTES, validateClaimUpload } from '@/lib/upload';
import { ingestDocument, type IngestDeps } from '@/server/services/documents';

const bytes = (s: string) => new Uint8Array(Buffer.from(s, 'latin1'));
const concat = (...p: Uint8Array[]) => new Uint8Array(Buffer.concat(p));

function chunk(type: string, data: number[]) {
  const body = concat(bytes(type), new Uint8Array(data));
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  out.set(body, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return new Uint8Array(out);
}
const PDF = bytes('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< >>\n%%EOF\n');
const PNG = concat(
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]),
  chunk('IDAT', [0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1]),
  chunk('IEND', []),
);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda, 0, 4, 0, 0, 1, 2, 3, 0xff, 0xd9]);

const check = (fileName: string, declaredMime: string, b: Uint8Array) => validateClaimUpload({ fileName, declaredMime, bytes: b });
const PDF_T = 'application/pdf';

describe('claim evidence validation (same function in the browser and on the server)', () => {
  it('accepts a complete PDF, PNG and JPEG', () => {
    expect(check('a.pdf', PDF_T, PDF).ok).toBe(true);
    expect(check('a.png', 'image/png', PNG).ok).toBe(true);
    expect(check('a.jpg', 'image/jpeg', JPEG).ok).toBe(true);
    expect(check('a.JPEG', 'image/jpeg', JPEG).ok).toBe(true);
  });

  it.each<[string, string, string, Uint8Array, string]>([
    ['empty', 'a.pdf', PDF_T, new Uint8Array(0), 'empty'],
    ['oversize', 'a.pdf', PDF_T, new Uint8Array(MAX_UPLOAD_BYTES + 1), 'too_large'],
    ['unsupported (GIF)', 'a.gif', 'image/gif', bytes('GIF89a....'), 'bad_type'],
    ['extension does not match content', 'a.png', 'image/png', PDF, 'bad_type'],
    ['declared type does not match content', 'a.pdf', 'image/png', PDF, 'bad_type'],
    ['no extension', 'invoice', PDF_T, PDF, 'bad_type'],
    ['double extension', 'a.pdf.exe', PDF_T, PDF, 'bad_type'],
    ['SVG', 'a.svg', 'image/svg+xml', bytes('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'), 'bad_type'],
    ['SVG renamed to PNG', 'a.png', 'image/png', bytes('<svg/>'), 'bad_type'],
    ['script', 'a.pdf', PDF_T, bytes('#!/bin/sh\nrm -rf /\n'), 'bad_type'],
    ['HTML script', 'a.jpg', 'image/jpeg', bytes('<script>alert(1)</script>'), 'bad_type'],
    ['zip', 'a.pdf', PDF_T, bytes('PK\u0003\u0004rest'), 'bad_type'],
    ['executable', 'a.pdf', PDF_T, bytes('MZ\u0090\u0000This program cannot be run in DOS mode'), 'bad_type'],
    ['ELF executable', 'a.png', 'image/png', bytes('\u007fELF\u0002'), 'bad_type'],
    ['PDF without %%EOF (truncated)', 'a.pdf', PDF_T, PDF.subarray(0, PDF.length - 10), 'unsafe_content'],
    ['PDF with %%EOF only far from the end', 'a.pdf', PDF_T, concat(PDF, new Uint8Array(2000)), 'unsafe_content'],
    ['truncated PNG', 'a.png', 'image/png', PNG.subarray(0, PNG.length - 6), 'unsafe_content'],
    ['truncated JPEG', 'a.jpg', 'image/jpeg', JPEG.subarray(0, JPEG.length - 2), 'unsafe_content'],
  ])('refuses %s', (_label, name, mime, b, reason) => {
    expect(check(name, mime, b)).toMatchObject({ ok: false, reason });
  });

  it('the server refuses a truncated PDF before scanning or storing it', async () => {
    const calls: string[] = [];
    const deps: IngestDeps = {
      scan: async () => (calls.push('scan'), { status: 'unavailable', engine: 'clamd', reason: 'not_configured' }),
      upload: async () => (calls.push('upload'), true),
      remove: async () => true,
      register: async () => (calls.push('register'), { ok: true, id: 'x' }),
      recordRejected: async (_o, _u, _c, reason) => void calls.push(reason),
      newId: () => 'id',
    };
    const r = await ingestDocument(deps, { orgId: 'o', userId: 'u', claimType: 'business_location', docType: 'address_proof', fileName: 'a.pdf', declaredMime: PDF_T, bytes: PDF.subarray(0, 20) });
    expect(r).toEqual({ ok: false, errorKey: 'file_unsafe_content' });
    expect(calls).toEqual(['unsafe_content']);
  });
});
