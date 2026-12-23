import { describe, expect, it } from 'vitest';
import { marketQuery, parseMarketFilters, priceLabel, priceState, ringgit, unitKey } from '@/lib/market';
import { moveItem } from '@/components/workspace/ProductPhotos';

const tm = (key: string, v?: Record<string, string | number>) =>
  key === 'price.quote' ? 'Request quotation' : key === 'price.from' ? `From ${v?.amount}` : key === 'price.per' ? `${v?.price} / ${v?.unit}` : key;
const tu = (key: string) => key;

describe('honest price states', () => {
  it('shows a number only when the business set one', () => {
    expect(priceState({ price_cents: 2500 })).toBe('fixed');
    expect(priceState({ price_cents: 2500, price_from: true })).toBe('from');
    expect(priceState({ price_cents: null })).toBe('quote');
    expect(priceState({ price_cents: 2500, ask_for_quote: true })).toBe('quote');
    expect(priceState({ price_cents: 2500, ask_for_quote: true, price_from: true })).toBe('quote');
  });

  it('formats Malaysian ringgit the same way everywhere', () => {
    expect(ringgit(123450, 'en')).toBe('RM 1,234.50');
    expect(ringgit(0, 'ms')).toBe('RM 0.00');
  });

  it('never prints an amount for a request-quotation item', () => {
    const l = priceLabel({ price_cents: 9900, ask_for_quote: true, unit: 'piece' }, 'en', tm, tu);
    expect(l).toEqual({ state: 'quote', text: 'Request quotation', amount: null, unit: null });
  });

  it('adds "From" and the unit when they apply', () => {
    expect(priceLabel({ price_cents: 2500, unit: 'kg' }, 'en', tm, tu).text).toBe('RM 25.00 / uKg');
    expect(priceLabel({ price_cents: 2500, price_from: true }, 'en', tm, tu).text).toBe('From RM 25.00');
  });

  it('maps stored units to message keys', () => {
    expect(unitKey('piece')).toBe('uPiece');
    expect(unitKey('job')).toBe('uJob');
  });
});

describe('marketplace filters in the URL', () => {
  it('defaults to no filters and page 1', () => {
    expect(parseMarketFilters({})).toEqual({ q: undefined, categories: [], state: undefined, kind: undefined, price: undefined, availability: undefined, sort: undefined, page: 1 });
  });

  it('drops anything malformed instead of failing', () => {
    const f = parseMarketFilters({ kind: 'drone', price: 'free', availability: 'never', sort: 'random', page: '-3', state: 'Atlantis', category: ['Bad Slug!', 'ok-slug'] });
    expect(f).toMatchObject({ kind: undefined, price: undefined, availability: undefined, sort: undefined, state: undefined, page: 1, categories: ['ok-slug'] });
  });

  it('round-trips a full filter set', () => {
    const f = parseMarketFilters({ q: 'rattan chair', category: ['furniture', 'woodwork'], state: 'Selangor', kind: 'product', price: 'quote', availability: 'made_to_order', sort: 'price_asc', page: '3' });
    const sp = new URLSearchParams(marketQuery(f));
    const back = parseMarketFilters({ q: sp.get('q') ?? undefined, category: sp.getAll('category'), state: sp.get('state') ?? undefined, kind: sp.get('kind') ?? undefined, price: sp.get('price') ?? undefined, availability: sp.get('availability') ?? undefined, sort: sp.get('sort') ?? undefined, page: sp.get('page') ?? undefined });
    expect(back).toEqual(f);
    expect(marketQuery({})).toBe('');
    expect(marketQuery({ page: 1 })).toBe('');
  });

  it('caps the search text and the number of categories', () => {
    expect(parseMarketFilters({ q: 'x'.repeat(200) }).q).toHaveLength(80);
    expect(parseMarketFilters({ category: Array.from({ length: 40 }, (_, i) => `cat-${i + 10}`) }).categories).toHaveLength(20);
  });
});

describe('photo order', () => {
  it('moves one photo and leaves the others in order', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
  });

  it('ignores moves that go nowhere', () => {
    const l = ['a', 'b'];
    expect(moveItem(l, 1, 1)).toBe(l);
    expect(moveItem(l, -1, 0)).toBe(l);
    expect(moveItem(l, 0, 5)).toBe(l);
  });
});
