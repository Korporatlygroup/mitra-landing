import { getTranslations } from 'next-intl/server';
import PageHeader from '@/components/shared/PageHeader';
import { Link } from '@/i18n/navigation';
import { pageTitle } from '@/lib/metadata';
import { requireSession } from '@/server/session';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return pageTitle(locale, 'membershipPay.statusTitle');
}

const STATUSES = new Set(['pending', 'paid', 'failed', 'expired']);

/**
 * Where Billplz sends the user back. Shows status ONLY: it reads our own payments row (set by the verified callback) and never
 * writes or activates anything. The Billplz redirect parameters are ignored, so a forged return link cannot change membership.
 */
export default async function PaymentReturnPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ payment?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const session = await requireSession({ locale, path: '/settings/membership/payment' });
  const t = await getTranslations({ locale, namespace: 'membershipPay' });
  const id = typeof sp.payment === 'string' && /^[0-9a-f-]{36}$/i.test(sp.payment) ? sp.payment : null;
  // Row-level security: only members of the paying organisation can read the row.
  const { data } = id ? await session.supabase.from('payments').select('status').eq('id', id).maybeSingle() : { data: null };
  const status = data && STATUSES.has(data.status) ? (data.status as string) : null;
  return (
    <div className="pad-page">
      <PageHeader title={t('statusTitle')} />
      <div role="status" aria-live="polite" data-testid="payment-status" data-status={status ?? 'unknown'}>
        <p>{status ? t(`status_${status}`) : t('notFound')}</p>
      </div>
      <p><Link href="/settings/membership" locale={locale} className="btn btn-secondary">{t('back')}</Link></p>
    </div>
  );
}
