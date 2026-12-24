import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { buildBillForm, getBillplzConfig, parseCallback, planAmountSen, ringgitToSen, signatureSource, verifyXSignature } from '@/lib/billplz';
import { billplzTimeToIso, handleBillplzCallback, startPayment, type ApplyCallback } from '@/server/services/payments';

// Worked example from the Billplz API docs (redirect X Signature), checked independently with HMAC-SHA256.
const DOC_KEY = 'S-s7b4yWpp9h7rrkNM1i3Z_g';
const DOC_REDIRECT = { 'billplz[id]': 'zq0tm2wc', 'billplz[paid_at]': '2018-09-27 15:15:09 +0800', 'billplz[paid]': 'true' };
const DOC_SOURCE = 'billplzidzq0tm2wc|billplzpaid_at2018-09-27 15:15:09 +0800|billplzpaidtrue';
const DOC_SIG = '4aab095fe5a39b1d534500988f9a0cb085cd1b6d5bbb55dd4e02ea6fa102b47b';

const KEY = 'test-x-signature-key';
const sign = (fields: Record<string, string>, key = KEY) => ({ ...fields, x_signature: createHmac('sha256', key).update(signatureSource(fields)).digest('hex') });
const paidCallback = () =>
  sign({ id: 'W_79pJDk', collection_id: 'inbmmepb', paid: 'true', state: 'paid', amount: '9900', paid_amount: '9900', due_at: '2027-1-5', email: 'owner@example.test', mobile: '', name: 'OWNER', url: 'https://www.billplz.com/bills/W_79pJDk', paid_at: '2027-01-05 10:00:00 +0800' });

describe('X Signature', () => {
  it('builds the documented source string (key+value, case-insensitive sort, "|")', () => {
    expect(signatureSource(DOC_REDIRECT)).toBe(DOC_SOURCE);
  });
  it('accepts the documented worked example', async () => {
    expect(createHmac('sha256', DOC_KEY).update(DOC_SOURCE).digest('hex')).toBe(DOC_SIG);
    expect(await verifyXSignature({ ...DOC_REDIRECT, 'billplz[x_signature]': DOC_SIG }, DOC_KEY)).toBe(true);
  });
  it('sorts case-insensitively', () => {
    expect(signatureSource({ b: '1', A: '2', c: '0', a: '0' })).toBe('a0|A2|b1|c0');
  });
  it('accepts a correctly signed callback', async () => {
    expect(await verifyXSignature(paidCallback(), KEY)).toBe(true);
  });
  it('rejects a tampered field', async () => {
    expect(await verifyXSignature({ ...paidCallback(), amount: '100' }, KEY)).toBe(false);
    expect(await verifyXSignature({ ...paidCallback(), paid: 'false' }, KEY)).toBe(false);
  });
  it('rejects an added field, the wrong key, a missing or malformed signature', async () => {
    expect(await verifyXSignature({ ...paidCallback(), extra: 'x' }, KEY)).toBe(false);
    expect(await verifyXSignature(paidCallback(), 'other-key')).toBe(false);
    const { x_signature: _drop, ...unsigned } = paidCallback();
    void _drop;
    expect(await verifyXSignature(unsigned, KEY)).toBe(false);
    expect(await verifyXSignature({ ...unsigned, x_signature: 'zz' }, KEY)).toBe(false);
    expect(await verifyXSignature(paidCallback(), '')).toBe(false);
  });
});

describe('amounts in sen', () => {
  it('converts ringgit to integer sen without floating point errors', () => {
    expect(ringgitToSen(99)).toBe(9900);
    expect(ringgitToSen(399)).toBe(39900);
    expect(ringgitToSen('0.1')).toBe(10);
    expect(ringgitToSen('19.99')).toBe(1999);
    expect(ringgitToSen('1.05')).toBe(105);
  });
  it('refuses zero, negatives and more than two decimals', () => {
    for (const bad of [0, -1, '1.005', 'abc', '', '1e3']) expect(() => ringgitToSen(bad)).toThrow();
  });
  it('takes plan prices from the shared plan list', () => {
    expect(planAmountSen('founding')).toBe(9900);
    expect(planAmountSen('standard')).toBe(39900);
  });
});

describe('configuration', () => {
  const full = { BILLPLZ_ENABLED: 'true', BILLPLZ_BASE_URL: 'https://www.billplz.com/api/', BILLPLZ_API_KEY: 'k', BILLPLZ_X_SIGNATURE_KEY: 's', BILLPLZ_COLLECTION_ID: 'c' };
  it('is off by default and when anything is missing', () => {
    expect(getBillplzConfig({})).toBeNull();
    expect(getBillplzConfig({ ...full, BILLPLZ_ENABLED: 'false' })).toBeNull();
    expect(getBillplzConfig({ ...full, BILLPLZ_ENABLED: '1' })).toBeNull();
    expect(getBillplzConfig({ ...full, BILLPLZ_API_KEY: '' })).toBeNull();
    expect(getBillplzConfig({ ...full, BILLPLZ_BASE_URL: 'http://www.billplz.com/api/' })).toBeNull();
  });
  it('is on only when enabled and complete', () => {
    expect(getBillplzConfig(full)?.baseUrl).toBe('https://www.billplz.com/api');
  });
});

describe('bill request', () => {
  const base = { collectionId: 'c', email: 'a@example.test', name: 'A', amountSen: 9900, description: 'x'.repeat(250), callbackUrl: 'https://app.inok.my/api/v1/payments/billplz/callback' };
  it('sends integer sen and trims description to 200 characters', () => {
    const f = buildBillForm(base);
    expect(f.get('amount')).toBe('9900');
    expect(f.get('description')).toHaveLength(200);
  });
  it('refuses a callback or redirect that is not HTTPS on port 443', () => {
    expect(() => buildBillForm({ ...base, callbackUrl: 'http://app.inok.my/cb' })).toThrow();
    expect(() => buildBillForm({ ...base, callbackUrl: 'https://app.inok.my:8443/cb' })).toThrow();
    expect(() => buildBillForm({ ...base, redirectUrl: 'http://app.inok.my/r' })).toThrow();
    expect(() => buildBillForm({ ...base, amountSen: 99.5 })).toThrow();
  });
});

describe('callback handling', () => {
  it('rejects a missing or bad signature with no database write', async () => {
    const apply = vi.fn<ApplyCallback>();
    const { x_signature: _drop, ...unsigned } = paidCallback();
    void _drop;
    expect((await handleBillplzCallback(unsigned, KEY, apply)).httpStatus).toBe(401);
    expect((await handleBillplzCallback({ ...paidCallback(), amount: '1' }, KEY, apply)).httpStatus).toBe(401);
    expect(apply).not.toHaveBeenCalled();
  });
  it('applies a verified paid callback and returns 200 only after the write', async () => {
    const apply = vi.fn<ApplyCallback>().mockResolvedValue({ status: 'paid' });
    const r = await handleBillplzCallback(paidCallback(), KEY, apply);
    expect(r).toEqual({ httpStatus: 200, status: 'paid' });
    expect(apply).toHaveBeenCalledWith(expect.objectContaining({ billId: 'W_79pJDk', paid: true, state: 'paid', amountSen: 9900, paidAt: '2027-01-05T10:00:00+08:00' }));
  });
  it('returns non-200 when the database write fails, so Billplz retries', async () => {
    const apply = vi.fn<ApplyCallback>().mockResolvedValue({ error: 'db_error' });
    expect((await handleBillplzCallback(paidCallback(), KEY, apply)).httpStatus).toBe(500);
  });
  it('is idempotent: a repeated callback does not activate twice or change a paid payment', async () => {
    // A tiny stand-in for service_payment_callback with the same rules.
    const db = { status: 'pending' as string, activations: 0, raw: null as unknown };
    const apply: ApplyCallback = async (a) => {
      if (db.status === 'paid') return { status: 'paid' };
      if (a.paid && a.state === 'paid') {
        db.status = 'paid';
        db.activations += 1;
        db.raw = a.raw;
      }
      return { status: db.status };
    };
    const first = paidCallback();
    expect((await handleBillplzCallback(first, KEY, apply)).httpStatus).toBe(200);
    for (let i = 0; i < 5; i++) expect((await handleBillplzCallback(paidCallback(), KEY, apply)).httpStatus).toBe(200);
    expect(db.activations).toBe(1);
    expect(db.raw).toEqual(first);
  });
  it('refuses malformed fields', async () => {
    const apply = vi.fn<ApplyCallback>();
    expect((await handleBillplzCallback(sign({ id: 'x', paid: 'yes', state: 'paid', amount: '9900' }), KEY, apply)).httpStatus).toBe(400);
    expect(apply).not.toHaveBeenCalled();
  });
  it('parses callback facts and Billplz times', () => {
    expect(parseCallback({ id: 'abc', paid: 'false', state: 'due', amount: '9900' })).toEqual({ billId: 'abc', paid: false, state: 'due', amountSen: 9900, paidAt: null });
    expect(billplzTimeToIso('2018-09-27 15:15:09 +0800')).toBe('2018-09-27T15:15:09+08:00');
    expect(billplzTimeToIso('soon')).toBeNull();
  });
});

describe('starting a payment (mocked Billplz, no real calls)', () => {
  const cfg = { baseUrl: 'https://www.billplz.com/api', apiKey: 'test-api-key', xSignatureKey: 's', collectionId: 'col1' };
  const input = { orgId: 'o', plan: 'founding' as const, email: 'a@example.test', name: 'A', description: 'INOK', callbackUrl: 'https://app.inok.my/api/v1/payments/billplz/callback', redirectUrl: 'https://app.inok.my/en/settings/membership/payment' };
  const deps = (res: Response | Error) => ({
    createPending: vi.fn().mockResolvedValue({ paymentId: 'p1', amountSen: 9900 }),
    setBill: vi.fn().mockResolvedValue({}),
    markFailed: vi.fn().mockResolvedValue(undefined),
    fetch: vi.fn().mockImplementation(async () => {
      if (res instanceof Error) throw res;
      return res;
    }) as unknown as typeof fetch,
  });
  it('creates the bill with Basic auth (key as username, empty password) and returns the bill page', async () => {
    const d = deps(new Response(JSON.stringify({ id: 'bill1', url: 'https://www.billplz.com/bills/bill1' }), { status: 200 }));
    const r = await startPayment(cfg, input, d);
    expect(r).toEqual({ ok: true, url: 'https://www.billplz.com/bills/bill1' });
    const [url, init] = (d.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe('https://www.billplz.com/api/v3/bills');
    expect(init.headers.authorization).toBe(`Basic ${btoa('test-api-key:')}`);
    expect((init.body as URLSearchParams).get('amount')).toBe('9900');
    expect((init.body as URLSearchParams).get('redirect_url')).toBe(`${input.redirectUrl}?payment=p1`);
    expect(d.setBill).toHaveBeenCalledWith('p1', 'bill1');
  });
  it('marks the payment failed when Billplz refuses or is unreachable', async () => {
    for (const res of [new Response('{}', { status: 422 }), new Error('offline')]) {
      const d = deps(res);
      expect(await startPayment(cfg, input, d)).toEqual({ ok: false, errorKey: 'payment_unavailable' });
      expect(d.markFailed).toHaveBeenCalledWith('p1');
      expect(d.setBill).not.toHaveBeenCalled();
    }
  });
});
