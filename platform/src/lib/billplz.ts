import { MEMBERSHIP_PLANS, type MembershipPlanKey } from './membership/plans';

/**
 * Billplz (API v3) helpers with no I/O: configuration, amounts in sen, the bill request and X Signature checks.
 * Payments are OFF unless BILLPLZ_ENABLED is exactly "true" and every other BILLPLZ_* value is set.
 * Secrets are read from the environment only; never log them.
 */

export interface BillplzConfig {
  baseUrl: string;
  apiKey: string;
  xSignatureKey: string;
  collectionId: string;
}

/** Null (payments off) unless enabled and fully configured. */
export function getBillplzConfig(env: Record<string, string | undefined> = process.env): BillplzConfig | null {
  if (env.BILLPLZ_ENABLED !== 'true') return null;
  const baseUrl = (env.BILLPLZ_BASE_URL ?? '').trim().replace(/\/+$/, '');
  const apiKey = env.BILLPLZ_API_KEY ?? '';
  const xSignatureKey = env.BILLPLZ_X_SIGNATURE_KEY ?? '';
  const collectionId = env.BILLPLZ_COLLECTION_ID ?? '';
  if (!/^https:\/\/[^\s/]+/i.test(baseUrl) || !apiKey || !xSignatureKey || !collectionId) return null;
  return { baseUrl, apiKey, xSignatureKey, collectionId };
}

export const billplzEnabled = (env: Record<string, string | undefined> = process.env): boolean => getBillplzConfig(env) !== null;

/** Whole ringgit to sen without floating point surprises: 99 -> 9900. Rejects anything that is not a positive amount with at most 2 decimals. */
export function ringgitToSen(rm: number | string): number {
  const s = String(rm).trim();
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new Error('invalid amount');
  const sen = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(sen) || sen <= 0) throw new Error('invalid amount');
  return sen;
}

/** The yearly price of a plan in sen, from the shared plan list (founding RM99, standard RM399). */
export const planAmountSen = (plan: MembershipPlanKey): number => ringgitToSen(MEMBERSHIP_PLANS[plan].annual);

export interface BillInput {
  collectionId: string;
  email: string;
  name: string;
  amountSen: number;
  description: string;
  callbackUrl: string;
  redirectUrl?: string;
  reference?: string;
}

const httpsOn443 = (u: string): boolean => {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && (url.port === '' || url.port === '443');
  } catch {
    return false;
  }
};

/** Form body for POST /api/v3/bills. Enforces the documented limits: name 255, description 200, HTTPS on port 443 for both URLs, amount in sen. */
export function buildBillForm(b: BillInput): URLSearchParams {
  if (!Number.isSafeInteger(b.amountSen) || b.amountSen <= 0) throw new Error('invalid amount');
  if (!httpsOn443(b.callbackUrl)) throw new Error('callback_url must be https on port 443');
  if (b.redirectUrl && !httpsOn443(b.redirectUrl)) throw new Error('redirect_url must be https on port 443');
  if (!b.email.includes('@')) throw new Error('email required');
  const f = new URLSearchParams({
    collection_id: b.collectionId,
    email: b.email,
    name: b.name.trim().slice(0, 255) || b.email.slice(0, 255),
    amount: String(b.amountSen),
    callback_url: b.callbackUrl,
    description: b.description.slice(0, 200),
  });
  if (b.redirectUrl) f.set('redirect_url', b.redirectUrl);
  if (b.reference) {
    f.set('reference_1_label', 'Payment');
    f.set('reference_1', b.reference.slice(0, 120));
  }
  return f;
}

/**
 * The X Signature source string: every field except x_signature as key+value, sorted case-insensitively (by code point
 * after lower-casing), joined with "|". Redirect fields arrive as billplz[id] etc. and sign as "billplzid...".
 */
export function signatureSource(fields: Record<string, string>): string {
  return Object.entries(fields)
    .filter(([k]) => k !== 'x_signature' && k !== 'billplz[x_signature]')
    .map(([k, v]) => `${k.replace(/\[|\]/g, '')}${v}`)
    .sort((a, b) => {
      const x = a.toLowerCase();
      const y = b.toLowerCase();
      return x < y ? -1 : x > y ? 1 : 0;
    })
    .join('|');
}

const hexToBytes = (hex: string): Uint8Array<ArrayBuffer> | null => {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  const out = new Uint8Array(new ArrayBuffer(32));
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
};

/** True only when x_signature is the HMAC-SHA256 (hex) of signatureSource(fields) with the X Signature key. Constant-time (Web Crypto verify). */
export async function verifyXSignature(fields: Record<string, string>, key: string): Promise<boolean> {
  const given = fields.x_signature ?? fields['billplz[x_signature]'];
  if (!key || !given) return false;
  const sig = hexToBytes(given);
  if (!sig) return false;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', k, sig, new TextEncoder().encode(signatureSource(fields)));
}

/** Parsed, signature-checked callback facts. */
export interface BillplzCallback {
  billId: string;
  paid: boolean;
  state: 'due' | 'paid' | 'deleted';
  amountSen: number;
  paidAt: string | null;
}

/** Reads the documented callback fields. Null when a required field is missing or malformed. */
export function parseCallback(fields: Record<string, string>): BillplzCallback | null {
  const billId = fields.id ?? '';
  const state = fields.state;
  const amountSen = Number(fields.amount);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(billId)) return null;
  if (state !== 'due' && state !== 'paid' && state !== 'deleted') return null;
  if (!Number.isSafeInteger(amountSen) || amountSen <= 0) return null;
  if (fields.paid !== 'true' && fields.paid !== 'false') return null;
  const paidAt = fields.paid_at ? fields.paid_at : null;
  return { billId, paid: fields.paid === 'true', state, amountSen, paidAt };
}
