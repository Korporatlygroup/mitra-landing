import { describe, expect, it } from 'vitest';
import { announcementDraft } from '@/lib/opportunity-announcement';

describe('announcement drafts', () => {
  it('preserves source and makes no application eligibility claim', () => {
    const draft = announcementDraft({ title: 'New SME measure', summary: 'The ministry announced a financing measure.',
      publisher: 'Finance Ministry', official_url: 'https://example.gov.my/announcement', categories: ['Business loans'], publication_date: '2026-12-01' }, new Date('2026-12-15'));
    expect(draft).toMatchObject({ category: 'financing', language: 'en', source_url: 'https://example.gov.my/announcement' });
    expect(String(draft?.body)).toContain('does not confirm programme eligibility');
  });
  it('holds drafts without an official source', () => {
    expect(announcementDraft({ title: 'A title', summary: 'A suitable summary', publisher: 'Agency' })).toBeNull();
  });
});
