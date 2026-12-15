import { describe, expect, it } from 'vitest';
import { MAX_UPLOAD_BYTES, detectKind, pdfHasRiskyTokens, sanitizeFileName, storagePathFor, validateUpload } from '@/lib/upload';

const enc = (s: string) => new TextEncoder().encode(s);
const pdf = (body = '1 0 obj <</Type /Catalog>> endobj\n%%EOF') => enc(`%PDF-1.7\n${body}`);
const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
const jpeg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);

describe('magic-byte detection', () => {
  it('recognises PDF, PNG and JPEG', () => {
    expect(detectKind(pdf())).toBe('pdf');
    expect(detectKind(png())).toBe('png');
    expect(detectKind(jpeg())).toBe('jpeg');
  });
  it('rejects everything else', () => {
    expect(detectKind(enc('MZ\x90\x00'))).toBeNull();
    expect(detectKind(enc('<html></html>'))).toBeNull();
    expect(detectKind(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBeNull(); // "%PDF" without the dash
    expect(detectKind(new Uint8Array())).toBeNull();
  });
});

describe('validateUpload', () => {
  it('accepts each type when extension, declared MIME and bytes agree', () => {
    expect(validateUpload({ fileName: 'ssm.pdf', declaredMime: 'application/pdf', bytes: pdf() })).toMatchObject({ ok: true, kind: 'pdf', storageExt: 'pdf' });
    expect(validateUpload({ fileName: 'a.PNG', declaredMime: 'image/png', bytes: png() })).toMatchObject({ ok: true, kind: 'png' });
    expect(validateUpload({ fileName: 'a.jpg', declaredMime: 'image/jpeg', bytes: jpeg() })).toMatchObject({ ok: true, storageExt: 'jpg' });
    expect(validateUpload({ fileName: 'a.jpeg', declaredMime: 'image/jpeg', bytes: jpeg() })).toMatchObject({ ok: true, storageExt: 'jpg' });
  });

  it('rejects zero bytes and oversize', () => {
    expect(validateUpload({ fileName: 'a.pdf', declaredMime: 'application/pdf', bytes: new Uint8Array() })).toMatchObject({ ok: false, reason: 'empty', errorKey: 'file_empty' });
    const big = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    big.set(pdf());
    expect(validateUpload({ fileName: 'a.pdf', declaredMime: 'application/pdf', bytes: big })).toMatchObject({ ok: false, reason: 'too_large', errorKey: 'file_too_large' });
    const exactly = new Uint8Array(MAX_UPLOAD_BYTES);
    exactly.set(pdf());
    expect(validateUpload({ fileName: 'a.pdf', declaredMime: 'application/pdf', bytes: exactly }).ok).toBe(true);
  });

  it.each([
    ['executable renamed .pdf', 'a.pdf', 'application/pdf', enc('MZ\x90\x00\x03')],
    ['html renamed .png', 'a.png', 'image/png', enc('<script>alert(1)</script>')],
    ['PNG bytes with .pdf name', 'a.pdf', 'application/pdf', png()],
    ['PDF bytes with .png name', 'a.png', 'image/png', pdf()],
    ['JPEG bytes declared as PNG', 'a.jpg', 'image/png', jpeg()],
    ['PDF with wrong declared mime', 'a.pdf', 'text/html', pdf()],
    ['PDF with empty declared mime', 'a.pdf', '', pdf()],
    ['no extension', 'a', 'application/pdf', pdf()],
    ['double extension ending in exe', 'a.pdf.exe', 'application/pdf', pdf()],
    ['svg', 'a.svg', 'image/svg+xml', enc('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['gif', 'a.gif', 'image/gif', enc('GIF89a')],
  ])('rejects spoofed or unsupported file: %s', (_n, fileName, declaredMime, bytes) => {
    expect(validateUpload({ fileName, declaredMime, bytes })).toMatchObject({ ok: false, reason: 'bad_type', errorKey: 'file_type_not_allowed' });
  });

  it.each(['/JavaScript', '/JS', '/Launch', '/EmbeddedFile', '/RichMedia', '/OpenAction'])('rejects a PDF containing %s', (token) => {
    const bytes = pdf(`1 0 obj <</Type /Action ${token} (app.alert(1))>> endobj`);
    expect(validateUpload({ fileName: 'a.pdf', declaredMime: 'application/pdf', bytes })).toMatchObject({ ok: false, reason: 'unsafe_content', errorKey: 'file_unsafe_content' });
  });

  it('decodes name obfuscation (/J#61vaScript)', () => {
    expect(pdfHasRiskyTokens(pdf('<</S /J#61vaScript>>'))).toBe(true);
    expect(pdfHasRiskyTokens(pdf('<</Open#41ction 5 0 R>>'.replace('Open#41ction', '/Open#41ction')))).toBe(true);
  });

  describe('/OpenAction', () => {
    it.each([
      '/OpenAction [5 0 R /FitH null]',
      '/OpenAction [5 0 R /XYZ 0 792 null]',
      '/OpenAction[ 3 0 R /Fit ]',
      '/Open#41ction [5 0 R /FitH 0]',
    ])('accepts a plain page destination: %s', (v) => {
      expect(pdfHasRiskyTokens(pdf(`1 0 obj <</Type /Catalog ${v}>> endobj`))).toBe(false);
    });
    it('accepts a reference to a destination object', () => {
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</Type /Catalog /OpenAction 7 0 R>> endobj\n7 0 obj [5 0 R /Fit] endobj'))).toBe(false);
    });
    it.each([
      '/OpenAction <</S /JavaScript /JS (app.alert(1))>>',
      '/OpenAction <</S /Launch /F (cmd.exe)>>',
      '/OpenAction <</S /URI /URI (http://example.test)>>',
      '/OpenAction <</S /GoToR /F (other.pdf) /D [0 /Fit]>>',
      '/OpenAction <</S /SubmitForm /F (http://example.test)>>',
      '/OpenAction 7 0 R',
      '/OpenAction (app.alert(1))',
      '/OpenAction [5 0 R /JavaScript]',
      '/OpenAction [ (x) ]',
    ])('rejects an action: %s', (v) => {
      expect(pdfHasRiskyTokens(pdf(`1 0 obj <</Type /Catalog ${v}>> endobj`))).toBe(true);
    });
    it('rejects a reference to an action object, also with escaped names, and unresolved or doubly defined ones', () => {
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</OpenAction 7 0 R>> endobj\n7 0 obj <</S /J#61vaScript /JS (x)>> endobj'))).toBe(true);
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</OpenAction 7 0 R>> endobj\n7 0 obj <</S /Launch>> endobj'))).toBe(true);
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</Op#65nAction 7 0 R>> endobj\n7 0 obj <</S /URI /URI (a)>> endobj'))).toBe(true);
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</OpenAction 7 0 R>> endobj\n7 0 obj [5 0 R /Fit] endobj\n7 0 obj <</S /Launch>> endobj'))).toBe(true);
    });
    it('compares every definition of the referenced object, not only the first two', () => {
      const ref = '1 0 obj <</OpenAction 7 0 R>> endobj\n';
      const fit = '7 0 obj [5 0 R /Fit] endobj\n';
      expect(pdfHasRiskyTokens(pdf(ref + fit + fit + fit))).toBe(false);
      expect(pdfHasRiskyTokens(pdf(ref + fit + fit + '7 0 obj <</S /Launch>> endobj\n'))).toBe(true);
      expect(pdfHasRiskyTokens(pdf(ref + '7 0 obj <</S /Launch>> endobj\n' + fit + fit))).toBe(true);
      expect(pdfHasRiskyTokens(pdf(ref + fit + fit + fit + fit + '7 0 obj (x) endobj\n'))).toBe(true);
    });
    it('rejects a reference when the file has object streams', () => {
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</OpenAction 7 0 R>> endobj\n7 0 obj [5 0 R /Fit] endobj\n2 0 obj <</Type /ObjStm /N 1 /First 4 /Length 9>> endobj'))).toBe(true);
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</Type /Catalog /OpenAction 7 0 R>> endobj\n2 0 obj <</Type /ObjStm /N 1>>\nstream\n7 0 [5 0 R /Fit]\nendstream'))).toBe(true);
    });
    it('is not fooled by decoys', () => {
      // a destination-looking definition in a string does not hide the real action; a different object number does not count
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</OpenAction 7 0 R /X (7 0 obj [5 0 R /Fit] endobj)>> endobj\n7 0 obj <</S /JavaScript /JS (x)>> endobj'))).toBe(true);
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</OpenAction 7 0 R>> endobj\n17 0 obj [5 0 R /Fit] endobj'))).toBe(true);
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</OpenAction 7 1 R>> endobj\n7 0 obj [5 0 R /Fit] endobj'))).toBe(true);
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</OpenAction [5 0 R /Fit] /OpenAction 7 0 R>> endobj'))).toBe(true);
    });
    it('a separate /JS elsewhere is still caught next to a destination', () => {
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</OpenAction [5 0 R /Fit]>> endobj\n9 0 obj <</S /Named /JS (x)>> endobj'))).toBe(true);
      expect(pdfHasRiskyTokens(pdf('1 0 obj <</OpenAction 7 0 R>> endobj\n7 0 obj [5 0 R /Fit] endobj\n9 0 obj <</JS 3 0 R>> endobj'))).toBe(true);
    });
    it('still rejects other markers next to a destination', () => {
      expect(pdfHasRiskyTokens(pdf('<</OpenAction [5 0 R /Fit] /AA <<>> >>'))).toBe(true);
    });
  });

  it('does not flag harmless names or token-like bytes inside stream bodies', () => {
    expect(pdfHasRiskyTokens(pdf('<</Type /JSONish /Subtype /Form>>'))).toBe(false);
    expect(pdfHasRiskyTokens(pdf('<</Length 20>>\nstream\nxx /JS yy /Launch zz\nendstream\nendobj'))).toBe(false);
  });
});

describe('sanitizeFileName', () => {
  it('strips path components', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('C:\\Users\\me\\ssm.pdf')).toBe('ssm.pdf');
    expect(sanitizeFileName('/tmp/x/y.png')).toBe('y.png');
  });
  it('strips control characters, line separators and bidi overrides', () => {
    const sep = String.fromCharCode(0x2028);
    const rlo = String.fromCharCode(0x202e);
    expect(sanitizeFileName(`a\r\nb\u0000c${sep}d${rlo}e.pdf`)).toBe('abcde.pdf');
    expect(sanitizeFileName('x\u0085y.pdf')).toBe('xy.pdf');
  });
  it('removes header-awkward characters and leading dots, collapses spaces', () => {
    expect(sanitizeFileName('  .hidden   file "x".pdf ')).toBe('hidden file _x_.pdf');
    expect(sanitizeFileName('a<b>c|d?.pdf')).toBe('a_b_c_d_.pdf');
  });
  it('limits to 120 characters and falls back when empty', () => {
    expect([...sanitizeFileName('a'.repeat(300) + '.pdf')]).toHaveLength(120);
    expect(sanitizeFileName('')).toBe('document');
    expect(sanitizeFileName('\u0000\u0001')).toBe('document');
    expect(sanitizeFileName('...')).toBe('document');
  });
});

describe('storagePathFor', () => {
  it('uses the validated extension, never the file name', () => {
    expect(storagePathFor('org-1', 'business_location', 'uuid-1', 'pdf')).toBe('org-1/business_location/uuid-1.pdf');
  });
});
