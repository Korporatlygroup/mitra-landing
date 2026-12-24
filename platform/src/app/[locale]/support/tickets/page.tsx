import { getTranslations } from 'next-intl/server';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';
import Pagination from '@/components/shared/Pagination';
import TicketRows from '@/components/support/TicketRows';
import { pageTitle } from '@/lib/metadata';
import { listMyTickets } from '@/server/services/support';
import { requireSession } from '@/server/session';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const SIZE = 20;

export async function generateMetadata({ params }: Props) {
  return pageTitle((await params).locale, 'support.my');
}

export default async function MyTicketsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const page = Math.max(1, Math.min(500, Number((await searchParams).page) || 1));
  const s = await requireSession({ locale, path: '/support/tickets', requireMfaIfNeeded: false });
  const t = await getTranslations({ locale, namespace: 'support' });
  const r = await listMyTickets(s.supabase, SIZE, (page - 1) * SIZE);
  if (!r.ok) throw new Error(`database read failed: ${r.errorKey}`);
  return (
    <div className="sup">
      <PageHeader title={t('my')} breadcrumbs={{ label: t('title'), items: [{ href: '/support', label: t('title') }, { label: t('my') }] }} />
      {r.data.tickets.length > 0 ? <TicketRows tickets={r.data.tickets} locale={locale} /> : <EmptyState icon="message" title={t('none')} text={t('noneText')} action={{ href: '/support/new', label: t('actions.problem') }} />}
      <Pagination page={page} pages={Math.ceil(r.data.total / SIZE)} hrefFor={(n) => `/support/tickets?page=${n}`} label={t('pager')} prev={t('prev')} next={t('next')} pageLabel={(n) => t('page', { n })} />
    </div>
  );
}
