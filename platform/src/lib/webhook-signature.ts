/** Verifies a Svix-style webhook signature (used by Resend): HMAC-SHA256 of "id.timestamp.body" with the base64 secret. */
export async function verifyWebhook(secret: string, headers: { id: string | null; timestamp: string | null; signature: string | null }, body: string, now = Date.now()): Promise<boolean> {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;
  const age = Math.abs(now / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return false; // replayed or far-off clock
  let key: CryptoKey;
  try {
    const raw = Uint8Array.from(atob(secret.replace(/^whsec_/, '')), (c) => c.charCodeAt(0));
    key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  } catch {
    return false;
  }
  const signed = new TextEncoder().encode(`${id}.${timestamp}.${body}`);
  for (const part of signature.split(' ')) {
    const [version, value] = part.split(',');
    if (version !== 'v1' || !value) continue;
    try {
      if (await crypto.subtle.verify('HMAC', key, Uint8Array.from(atob(value), (c) => c.charCodeAt(0)), signed)) return true;
    } catch {
      /* not base64: try the next one */
    }
  }
  return false;
}
