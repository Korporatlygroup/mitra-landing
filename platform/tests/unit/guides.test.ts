import { describe, expect, it } from 'vitest';
import { MESSAGES } from '@/i18n/messages';
import { guidesMode, tourFor } from '@/lib/guides/registry';

const get = (tree: unknown, path: string) => path.split('.').reduce<unknown>((t, p) => (t && typeof t === 'object' ? (t as Record<string, unknown>)[p] : undefined), tree);
const all = new Set(['business:edit', 'listing:publish', 'request:respond']);

describe('guides', () => {
  const tours = [
    tourFor('business', 'o', all)!, tourFor('business', 'o', new Set(['business:edit']))!, tourFor('buyer', null, new Set())!, tourFor('partner', 'o', new Set())!,
  ];
  it('picks the tour by role', () => {
    expect(tours.map((t) => t.key)).toEqual(['owner-start', 'member-start', 'buyer-start', 'partner-start']);
  });
  it('a member only sees steps their permissions allow', () => {
    const ids = tours[1]!.steps.map((s) => s.id);
    expect(ids).toContain('products');
    expect(ids).not.toContain('customers');
  });
  it('every step has text in en, ms and ta', () => {
    for (const t of tours) for (const s of t.steps) for (const l of ['en', 'ms', 'ta'] as const) {
      expect(get(MESSAGES[l], `guide.step.${s.id}.title`), `${l} ${s.id}`).toEqual(expect.any(String));
      expect(get(MESSAGES[l], `guide.step.${s.id}.body`), `${l} ${s.id}`).toEqual(expect.any(String));
    }
  });
  it('steps never point at a route outside the organisation or public pages', () => {
    for (const t of tours) for (const s of t.steps) expect(s.route === null || s.route.startsWith('/')).toBe(true);
  });
  it('the off switch and the browser-test opt-in', () => {
    expect(guidesMode('false')).toBe('off');
    expect(guidesMode('optin')).toBe('optin');
    expect(guidesMode(undefined)).toBe('on');
  });
});
