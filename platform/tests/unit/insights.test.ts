import { describe, expect, it } from 'vitest';
import { campaignLink, isGeneral, recommend, relevanceReasons, socialKit, trafficSource, type ReaderProfile } from '@/lib/insights';

const farmer: ReaderProfile = { sectors: ['agriculture'], state: 'Perak', interests: ['equipment'], markets: ['IN'], follows: [] };
const article = (over: Partial<Parameters<typeof relevanceReasons>[0]> = {}) => ({ category: 'news' as const, sectors: [] as string[], states: [] as string[], tags: [] as string[], markets: [] as string[], ...over });

describe('recommendation reasons (relevance only, never eligibility)', () => {
  it('recommends an agricultural opportunity to an agropreneur', () => {
    expect(relevanceReasons(article({ category: 'grants', sectors: ['agriculture'] }), farmer)).toContain('industry');
  });

  it('brings an equipment financing article to a business seeking equipment', () => {
    expect(relevanceReasons(article({ category: 'equipment' }), farmer)).toContain('interest');
  });

  it('matches an international trade fair on industry and target market', () => {
    expect(relevanceReasons(article({ category: 'trade_fairs', sectors: ['agriculture'], markets: ['IN'] }), farmer)).toEqual(['industry', 'market']);
  });

  it('keeps a general Malaysian opportunity for any industry, without inventing a reason', () => {
    const general = article({ category: 'grants', markets: ['MY'] });
    expect(isGeneral(general)).toBe(true);
    expect(recommend([general], { ...farmer, sectors: ['retail'], interests: [] })).toEqual([{ item: general, reasons: [] }]);
  });

  it('stops recommending what has closed', () => {
    const closed = { ...article({ category: 'equipment' }), deadline_on: '2026-12-01' };
    expect(recommend([closed], farmer, '2026-12-10')).toEqual([]);
    expect(recommend([{ ...closed, deadline_on: '2026-12-10' }], farmer, '2026-12-10')).toHaveLength(1);
  });

  it('does not recommend what is limited to another industry or state', () => {
    expect(recommend([article({ sectors: ['construction'], category: 'equipment' })], farmer)).toEqual([]);
    expect(recommend([article({ states: ['Johor'] })], farmer)).toEqual([]);
  });
});

describe('sharing and traffic sources', () => {
  const kit = socialKit({ title: 'Loans for machines', summary: 'What to prepare before applying.', slug: 'loans-for-machines-abc123', language: 'en', keywords: ['Agriculture', 'small business'], category: 'equipment' }, 'https://app.inok.my');

  it('builds one address per article and a tracked link per channel', () => {
    expect(kit.url).toBe('https://app.inok.my/en/news/loans-for-machines-abc123');
    expect(kit.links.facebook).toBe(campaignLink(kit.url, 'facebook', 'loans-for-machines-abc123'));
    expect(kit.links.facebook).toContain('utm_source=facebook&utm_medium=social');
    expect(kit.hashtags).toBe('#INOK #Agriculture #SmallBusiness');
  });

  it('uses only what the editor wrote', () => {
    expect(kit.captions.linkedin).toContain('What to prepare before applying.');
    expect(kit.captions.instagram).not.toContain('http');
  });

  it('classifies where a reader came from', () => {
    expect(trafficSource('linkedin', '', 'app.inok.my')).toBe('linkedin');
    expect(trafficSource(null, '', 'app.inok.my')).toBe('direct');
    expect(trafficSource(null, 'https://www.google.com.my/', 'app.inok.my')).toBe('search');
    expect(trafficSource(null, 'https://app.inok.my/en/news', 'app.inok.my')).toBe('internal');
    expect(trafficSource('<script>', 'https://example.org/', 'app.inok.my')).toBe('other');
  });
});

describe('category illustrations', () => {
  it('has one original illustration per category and a safe fallback', async () => {
    const { illustrationUrl } = await import('@/lib/insights');
    const { NEWS_CATEGORIES } = await import('@/server/services/news');
    const { existsSync } = await import('node:fs');
    for (const c of NEWS_CATEGORIES) {
      expect(illustrationUrl(c)).toBe(`/news-art/${c}.svg`);
      expect(existsSync(`public/news-art/${c}.svg`)).toBe(true);
    }
    expect(illustrationUrl('../etc')).toBe('/news-art/news.svg');
  });
});

describe('licensed news photographs', () => {
  it('records source, author and a commercial-use licence for every photograph, with files and alt text', async () => {
    const { readFileSync, existsSync } = await import('node:fs');
    const manifest = JSON.parse(readFileSync('content/news-photos/manifest.json', 'utf8')) as { articles: Record<string, string>[] };
    const migration = readFileSync('supabase/migrations/20260701000321_news_photo_covers.sql', 'utf8');
    expect(manifest.articles.length).toBeGreaterThanOrEqual(17);
    for (const a of manifest.articles) {
      expect(a.licence).toMatch(/^(CC0|CC BY( 2\.0| 3\.0| 4\.0)?|CC BY-SA \d\.\d|Public domain)$/);
      expect(a.licence).not.toMatch(/NC|ND/);
      expect(a.source_url).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(a.author.length).toBeGreaterThan(1);
      expect(a.alt.length).toBeGreaterThanOrEqual(20);
      expect(a.alt.length).toBeLessThanOrEqual(200);
      expect(a.caption.length).toBeLessThanOrEqual(200);
      expect(a.credit.length).toBeLessThanOrEqual(160);
      expect(a.credit).toMatch(/via Wikimedia Commons$/);
      expect(a.cover_path).toMatch(/^[a-f0-9-]{36}-w\.webp$/);
      expect(existsSync(`content/news-photos/${a.slug}-w.webp`)).toBe(true);
      expect(existsSync(`content/news-photos/${a.slug}-s.webp`)).toBe(true);
      expect(migration).toContain(a.cover_path);
    }
  });
});
