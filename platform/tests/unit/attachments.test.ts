import { describe, expect, it } from 'vitest';
import {
  ATTACHMENT_KINDS, ATTACHMENT_MIMES, MAX_ATTACHMENTS_PER_MESSAGE, MAX_ATTACHMENT_BYTES, MAX_IMAGE_INPUT_BYTES, attachmentStatus, attachmentUrl, categoryOfMime,
  declaredMimeFits, extLabelOfMime, formatFileSize, kindFromExtension, precheckFile,
} from '@/lib/attachments';

describe('limits', () => {
  it('are 10 MB per file and 5 files per message, and photos may be larger before they are shrunk', () => {
    expect(MAX_ATTACHMENT_BYTES).toBe(10 * 1024 * 1024);
    expect(MAX_ATTACHMENTS_PER_MESSAGE).toBe(5);
    expect(MAX_IMAGE_INPUT_BYTES).toBeGreaterThan(MAX_ATTACHMENT_BYTES);
  });
  it('every kind has a distinct MIME type and the bucket list is the same set', () => {
    expect(new Set(ATTACHMENT_MIMES).size).toBe(Object.keys(ATTACHMENT_KINDS).length);
  });
});

describe('precheckFile (the browser check before upload)', () => {
  const f = (name: string, type: string, size = 1000) => ({ name, type, size });
  it('accepts the allowed kinds', () => {
    for (const [n, t] of [['a.jpg', 'image/jpeg'], ['a.PNG', 'image/png'], ['a.webp', 'image/webp'], ['a.pdf', 'application/pdf'], ['a.docx', ''], ['a.xlsx', 'application/octet-stream'], ['a.pptx', ''], ['a.txt', 'text/plain'], ['a.csv', 'application/vnd.ms-excel']] as const) {
      expect(precheckFile(f(n, t)).ok, n).toBe(true);
    }
  });
  it('says why it refuses', () => {
    expect(precheckFile(f('a.pdf', 'application/pdf', 0))).toEqual({ ok: false, errorKey: 'file_empty' });
    expect(precheckFile(f('setup.exe', 'application/x-msdownload'))).toEqual({ ok: false, errorKey: 'file_type_not_allowed' });
    expect(precheckFile(f('logo.svg', 'image/svg+xml'))).toEqual({ ok: false, errorKey: 'file_type_not_allowed' });
    expect(precheckFile(f('photos.zip', 'application/zip'))).toEqual({ ok: false, errorKey: 'file_type_not_allowed' });
    expect(precheckFile(f('a.pdf', 'image/png'))).toEqual({ ok: false, errorKey: 'file_type_not_allowed' });
    expect(precheckFile(f('a.pdf', 'application/pdf', MAX_ATTACHMENT_BYTES + 1))).toEqual({ ok: false, errorKey: 'file_too_large' });
  });
  it('lets a big phone photo through to be shrunk, but not a big document', () => {
    expect(precheckFile(f('IMG.jpg', 'image/jpeg', 25 * 1024 * 1024)).ok).toBe(true);
    expect(precheckFile(f('IMG.jpg', 'image/jpeg', MAX_IMAGE_INPUT_BYTES + 1))).toEqual({ ok: false, errorKey: 'file_too_large' });
    expect(precheckFile(f('big.pdf', 'application/pdf', 25 * 1024 * 1024))).toEqual({ ok: false, errorKey: 'file_too_large' });
  });
});

describe('helpers', () => {
  it('kindFromExtension ignores case and folders', () => {
    expect(kindFromExtension('C:\\Users\\me\\Quote.PDF')).toBe('pdf');
    expect(kindFromExtension('a.tar.gz')).toBeNull();
    expect(kindFromExtension('noext')).toBeNull();
  });
  it('declaredMimeFits', () => {
    expect(declaredMimeFits('csv', 'text/plain')).toBe(true);
    expect(declaredMimeFits('pdf', 'text/plain')).toBe(false);
    expect(declaredMimeFits('jpeg', '')).toBe(true);
  });
  it('formatFileSize is short and localised', () => {
    expect(formatFileSize(820 * 1024, 'en')).toMatch(/820/);
    expect(formatFileSize(1.4 * 1024 * 1024, 'en')).toMatch(/1\.4/);
    expect(formatFileSize(1.4 * 1024 * 1024, 'ms')).toMatch(/1[.,]4/);
    expect(formatFileSize(500, 'zh-Hans')).toBeTruthy();
  });
  it('maps stored scan columns to what a reader sees', () => {
    expect(attachmentStatus('clean', null)).toBe('clean');
    expect(attachmentStatus('pending', null)).toBe('scanning');
    expect(attachmentStatus('failed', 'unavailable')).toBe('scanning');
    expect(attachmentStatus('failed', null)).toBe('scanning');
    expect(attachmentStatus('failed', 'encrypted')).toBe('replace');
    expect(attachmentStatus('infected', null)).toBe('blocked');
  });
  it('labels and urls', () => {
    expect(extLabelOfMime('application/pdf')).toBe('PDF');
    expect(extLabelOfMime('image/jpeg')).toBe('JPG');
    expect(extLabelOfMime('application/x-unknown')).toBe('FILE');
    expect(categoryOfMime('image/webp')).toBe('image');
    expect(categoryOfMime('text/csv')).toBe('document');
    expect(attachmentUrl('abc')).toBe('/api/v1/message-attachments/abc');
    expect(attachmentUrl('abc', true)).toBe('/api/v1/message-attachments/abc?dl=1');
  });
});
