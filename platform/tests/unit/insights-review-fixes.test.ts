import { describe, expect, it } from 'vitest';
import { isOversizedNonUpload } from '@/lib/body-guard';
import { calendarFile, coverSrcSet, malaysiaTimeToIso, recommend, templateOf, youtubeId } from '@/lib/insights';

const id = '00000000-0000-4000-8000-000000000001';
const big = String(3 * 1024 * 1024);

describe('business insights: helpers and review fixes', () => {
  it('lets the article editor receive uploads, and nothing else under admin', () => {
    expect(isOversizedNonUpload('POST', big, `/en/admin/news/${id}`)).toBe(false);
    expect(isOversizedNonUpload('POST', big, '/ms/admin/news/new')).toBe(false);
    expect(isOversizedNonUpload('POST', big, '/en/admin/news')).toBe(true);
    expect(isOversizedNonUpload('POST', big, `/en/admin/users/${id}`)).toBe(true);
  });
  it('reads the editor time as Malaysia time, so saving again does not move it', () => {
    expect(malaysiaTimeToIso('2026-12-10T09:30')).toBe('2026-12-10T01:30:00.000Z');
    expect(malaysiaTimeToIso('tomorrow')).toBeNull();
  });
  it('accepts only https YouTube addresses', () => {
    expect(youtubeId('https://youtu.be/aaaaaaaaaaa')).toBe('aaaaaaaaaaa');
    expect(youtubeId('http://youtu.be/aaaaaaaaaaa')).toBeNull();
    expect(youtubeId('https://example.test/watch?v=aaaaaaaaaaa')).toBeNull();
  });
  it('keeps calendar text from adding its own lines', () => {
    const file = calendarFile({ uid: 'a', title: 'Fair\r\nATTENDEE:x', starts: '2027-01-02', url: 'https://app.inok.my/en/news/a' });
    expect(file).not.toMatch(/^ATTENDEE/m);
    expect(file).toContain('DTSTART;VALUE=DATE:20270102');
  });
  it('picks a layout and a small cover copy', () => {
    expect(templateOf('trade_fairs')).toBe('event');
    expect(templateOf('news')).toBe('news');
    expect(coverSrcSet(null)).toBeUndefined();
  });
  it('does not recommend a finished event or something the reader hid', () => {
    const base = { tags: [], sectors: [], states: [], markets: [], category: 'news' as const, deadline_on: null };
    const profile = { sectors: [], state: null, interests: [], markets: [], follows: [] };
    const got = recommend([{ ...base, id: 'a', over: true }, { ...base, id: 'b' }, { ...base, id: 'c' }], profile, '2026-12-10', { hidden: new Set(['c']), liked: new Set() });
    expect(got.map((x) => x.item.id)).toEqual(['b']);
  });
});
