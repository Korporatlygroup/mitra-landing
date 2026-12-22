import { describe, expect, it } from 'vitest';
import { toPublicBusiness } from '@/lib/public-business';

const o = 'https://app.inok.my';
const logo = '11111111-1111-1111-1111-111111111111';

describe('public business projection', () => {
  it('keeps only allow-listed fields', () => {
    const b = toPublicBusiness({ slug: 'kedai-ali', name: 'Kedai Ali', category: { name_en: 'Grocery' }, state: 'Selangor', district: 'Klang', country: 'MY', reviewed: [{ decided_at: '2026-01-01' }], email: 'a@b.c', phone: '1' } as never, o, { logo });
    expect(b).toEqual({ slug: 'kedai-ali', name: 'Kedai Ali', category: 'Grocery', location: 'Klang, Selangor', reviewed: true, logo_url: `${o}/api/v1/listing-media/${logo}`, cover_url: null, url: `${o}/en/directory/kedai-ali` });
  });
  it('never claims review without a decision, and drops bad slugs and media ids', () => {
    expect(toPublicBusiness({ slug: 'ok-shop', name: 'X', reviewed: [{ decided_at: null }] }, o, { logo: '../x' })).toMatchObject({ reviewed: false, logo_url: null });
    expect(toPublicBusiness({ slug: '../etc', name: 'X' }, o)).toBeNull();
    expect(toPublicBusiness({ slug: 'ok-shop', name: ' ' }, o)).toBeNull();
  });
});
