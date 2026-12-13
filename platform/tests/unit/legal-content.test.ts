import { describe, expect, it } from 'vitest';
import { LEGAL_CONTENT, getLegalContent } from '@/content/legal';
import { LEGAL_CONTACT, LEGAL_DOCS, fillDocument, type Block, type LegalDocument } from '@/lib/legal';
import { optionalCheckbox, signUpSchema } from '@/lib/schemas';

const LANGS = ['en', 'ms', 'ta'] as const;
const textOf = (d: LegalDocument): string =>
  [d.title, d.intro, ...d.sections.flatMap((s) => [s.title, ...s.blocks.flatMap((b: Block) => ('p' in b ? [b.p] : 'ul' in b ? b.ul : [...b.table.head, ...b.table.rows.flat()]))])].join('\n');
const all = LANGS.flatMap((l) => LEGAL_DOCS.map((s) => [`${l}/${s}`, textOf(fillDocument(LEGAL_CONTENT[l][s]))] as const));

describe('legal documents are consistent across languages', () => {
  it('have the same sections, block kinds, list lengths and table sizes', () => {
    const shape = (d: LegalDocument) =>
      d.sections.map((s) => `${s.id}:${s.blocks.map((b) => ('p' in b ? 'p' : 'ul' in b ? `ul${b.ul.length}` : `t${b.table.head.length}x${b.table.rows.length}`)).join(',')}`);
    for (const slug of LEGAL_DOCS) for (const l of ['ms', 'ta'] as const) expect(shape(LEGAL_CONTENT[l][slug]), `${l}/${slug}`).toEqual(shape(LEGAL_CONTENT.en[slug]));
  });

  it('serves each language its own text', () => {
    expect(getLegalContent('ta', 'privacy').title).not.toBe(getLegalContent('en', 'privacy').title);
    expect(getLegalContent('ms', 'privacy').title).toBe('Notis Privasi');
    expect(getLegalContent('xx', 'privacy').title).toBe('Privacy Notice');
  });

  it('terms have 15 sections', () => {
    expect(LEGAL_CONTENT.en.terms.sections).toHaveLength(15);
  });
});

describe('legal text is publishable and makes no claim the platform cannot back', () => {
  it.each(all)('%s', (_name, text) => {
    // No drafting notes, placeholders, unresolved tokens or internal detail.
    expect(text).not.toMatch(/\[[^\]]*\]|\{\w+\}|TODO|FIXME/);
    const t = text.toLowerCase();
    for (const bad of [
      'draft', 'not yet', 'to be provided', 'to be confirmed', 'proposed', 'management', 'counsel', 'staging', 'backup', 'scanner',
      'fully compliant', 'we are compliant', 'never share', '100% secure', 'fully secure', 'iso 27001', 'soc 2', 'we guarantee', 'google analytics',
    ]) expect(t.includes(bad), bad).toBe(false);
    expect(t).not.toMatch(/\bssm\b/);
  });

  it('terms deny escrow and keep mandatory consumer rights', () => {
    const t = textOf(LEGAL_CONTENT.en.terms);
    expect(t).toContain('does not currently process payments, hold customer funds or operate an escrow service');
    expect(t).toContain('Consumer Protection Act 1999');
    expect(t).toContain('cannot lawfully be excluded');
  });

  it('privacy names every provider, the hosting country and the access period', () => {
    const p = textOf(LEGAL_CONTENT.en.privacy);
    for (const s of ['Supabase', 'Cloudflare', 'Resend', 'Japan', '21 days', 'never pre-selected']) expect(p).toContain(s);
  });

  it('government notice states independence and no guarantee', () => {
    const g = textOf(LEGAL_CONTENT.en['government-disclaimer']);
    for (const s of ['not a government agency', 'last verified', 'preliminary guidance', 'does not guarantee approval or funding', 'official channel', 'final decision']) expect(g).toContain(s);
  });

  it('cookie policy lists what the code sets, and the contact is filled in', () => {
    const c = textOf(fillDocument(LEGAL_CONTENT.en.cookies));
    for (const n of ['sb-', 'inok_org', 'inok_sb', 'NEXT_LOCALE', 'inok.board.view', 'inok.deals.details', 'inok-checklist-', 'mitra.catalogue.compare.v1', LEGAL_CONTACT]) expect(c).toContain(n);
  });
});

describe('sign-up marketing consent', () => {
  const base = { email: 'a@example.test', password: 'Abcdefghi1', displayName: 'A', language: 'en', acceptTerms: 'on', acceptPrivacy: 'on' };
  it('is optional and false unless ticked', () => {
    expect(signUpSchema.parse(base).acceptMarketing).toBe(false);
    expect(signUpSchema.parse({ ...base, acceptMarketing: 'on' }).acceptMarketing).toBe(true);
    expect(optionalCheckbox.parse(undefined)).toBe(false);
  });
  it('terms and privacy stay required', () => {
    expect(signUpSchema.safeParse({ ...base, acceptTerms: undefined }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...base, acceptPrivacy: undefined }).success).toBe(false);
  });
});
