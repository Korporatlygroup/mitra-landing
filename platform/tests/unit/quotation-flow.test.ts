import { describe, expect, it } from 'vitest';
import { formatAmount } from '@/lib/money';
import { notificationTarget } from '@/lib/notification-ui';
import { draftFromVersion, type DraftSourceVersion } from '@/lib/quote-draft';
import { canDraftQuote, effectiveStatus } from '@/server/services/quote-state';
import type { NotificationRow } from '@/server/services/verification';

const now = new Date('2026-11-10T00:00:00Z');
const past = '2026-11-01T15:59:59+00:00';
const future = '2026-11-20T15:59:59+00:00';

describe('quotation flow rules', () => {
  it('a sent quotation past its validity is expired', () => {
    expect(effectiveStatus('sent', past, now)).toBe('expired');
    expect(effectiveStatus('sent', future, now)).toBe('sent');
    expect(effectiveStatus('accepted', past, now)).toBe('accepted');
  });
  it('a new version is possible after declined, withdrawn or expired, never while waiting or after acceptance', () => {
    for (const s of ['draft', 'revision_requested', 'declined', 'withdrawn', 'expired'] as const) expect(canDraftQuote(s, future, now), s).toBe(true);
    expect(canDraftQuote('sent', past, now)).toBe(true);
    expect(canDraftQuote('sent', future, now)).toBe(false);
    expect(canDraftQuote('accepted', past, now)).toBe(false);
  });
  it('prints amounts with two decimals', () => {
    expect([formatAmount(2400), formatAmount('3.5'), formatAmount('10.25'), formatAmount('1234567.5'), formatAmount('999')]).toEqual(['2,400.00', '3.50', '10.25', '1,234,567.50', '999.00']);
  });
  it('a quotation notification can be opened', () => {
    expect(notificationTarget({ entity_type: 'quotation', entity_id: 'q1', kind: 'quote.sent' } as NotificationRow)).toBe('/enquiries/quotation/q1');
  });
});

describe('editor prefill from the current version', () => {
  const version: DraftSourceVersion = {
    scope_text: 'Uniforms', exclusions: null, tax_treatment: 'No tax', delivery_timing: 'Two weeks', terms_text: null, valid_until: future,
    delivery_fee: 5, tax_amount: 0, booking_date: '2026-12-01', completion_by: null, deposit_terms: 'No deposit', cancellation_option: 'free_7d', cancellation_text: null,
  };
  const lines = [{ description: 'Shirt', quantity: 2.5, unit: 'pieces', unit_price: 3.33 }];
  it('copies the terms and lines as editor strings', () => {
    expect(draftFromVersion(version, lines, '2026-11-10')).toMatchObject({
      scope: 'Uniforms', delivery_fee: '5', tax_amount: '0', valid_until: future, booking_date: '2026-12-01',
      lines: [{ description: 'Shirt', quantity: '2.5', unit: 'pieces', unit_price: '3.33' }],
    });
  });
  it('leaves past dates blank', () => {
    expect(draftFromVersion({ ...version, valid_until: past, booking_date: '2026-11-01' }, lines, '2026-11-10')).toMatchObject({ valid_until: '', booking_date: '' });
  });
});
