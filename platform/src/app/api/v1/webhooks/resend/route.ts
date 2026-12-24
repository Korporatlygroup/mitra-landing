import type { NextRequest } from 'next/server';
import { verifyWebhook } from '@/lib/webhook-signature';
import * as priv from '@/server/privileged';

export const dynamic = 'force-dynamic';

/**
 * Bounce and complaint reports from the mail provider. Off (404) until RESEND_WEBHOOK_SECRET is set. A permanent bounce or a
 * complaint stops all further optional email to that address. Delivery reports for Help & Feedback emails are kept with the ticket.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return new Response(null, { status: 404 });
  const body = (await request.text()).slice(0, 100_000);
  const ok = await verifyWebhook(secret, { id: request.headers.get('svix-id'), timestamp: request.headers.get('svix-timestamp'), signature: request.headers.get('svix-signature') }, body);
  if (!ok) return new Response(null, { status: 401 });
  let event: { type?: string; data?: { email_id?: unknown; to?: unknown; bounce?: { type?: string } } };
  try {
    event = JSON.parse(body);
  } catch {
    return new Response(null, { status: 400 });
  }
  const delivery = { 'email.delivered': 'delivered', 'email.delivery_delayed': 'delayed', 'email.bounced': 'bounced', 'email.complained': 'complained' }[event.type ?? ''];
  if (delivery && typeof event.data?.email_id === 'string') {
    const r = await priv.supportEmailRpc('service_support_email_event', { p_provider: event.data.email_id.slice(0, 100), p_event: delivery });
    if (r.error) return new Response(null, { status: 500 }); // the provider retries
  }
  const reason = event.type === 'email.complained' ? 'complained' : event.type === 'email.bounced' && event.data?.bounce?.type === 'Permanent' ? 'bounced' : null;
  if (reason) {
    const to = event.data?.to;
    for (const email of (Array.isArray(to) ? to : [to]).filter((v): v is string => typeof v === 'string' && v.includes('@')).slice(0, 20)) {
      const r = await priv.emailRpc('email_suppress', { p_email: email, p_reason: reason });
      if (r.error) return new Response(null, { status: 500 }); // the provider retries
    }
  }
  return new Response(null, { status: 200 });
}
