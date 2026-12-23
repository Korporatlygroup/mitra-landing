import { getFormatter, getTranslations } from 'next-intl/server';
import ConversationFilter from '@/components/messages/ConversationFilter';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';
import StatusIndicator, { type IndicatorTone } from '@/components/shared/StatusIndicator';
import Icon from '@/components/ui/Icon';
import { initialsOf, paletteFor } from '@/components/ui/Tag';
import { Link } from '@/i18n/navigation';
import { quoteRef } from '@/lib/deal-view';
import { money } from '@/lib/money';
import { pageTitle } from '@/lib/metadata';
import { listConversationNames } from '@/server/services/enquiries';
import { effectiveStatus, type QuoteStatus } from '@/server/services/quote-state';
import { requireSession } from '@/server/session';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'work.quotations.title');
}

/** The list's filter tabs, by the status a person sees (an unanswered quotation past its validity date counts as expired, so as closed). */
const FILTERS: Record<string, string[]> = { sent: ['sent'], revision_requested: ['revision_requested'], draft: ['draft'], accepted: ['accepted'], closed: ['declined', 'withdrawn', 'expired'] };

const TONE: Record<string, IndicatorTone> = { draft: 'neutral', sent: 'info', revision_requested: 'warning', accepted: 'success', declined: 'danger', withdrawn: 'neutral', expired: 'warning' };

/**
 * Every quotation the signed-in person may see, newest change first. Row-level security limits the rows to their own
 * conversations. Each row opens the existing quotation page, or the conversation for the seller's unsent draft.
 */
export default async function QuotationsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string }> }) {
  const { locale } = await params;
  const { status: wanted } = await searchParams;
  const s = await requireSession({ locale, requireOrg: true, path: '/enquiries/quotation', requireMfaIfNeeded: false });
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  const db = s.supabase;
  const myOrgIds = s.memberships.map((m) => m.org.id);

  const { data: quotes } = await db.from('quotations').select('id, enquiry_id, seller_org_id, status, current_version_id, updated_at').order('updated_at', { ascending: false }).limit(100);
  // A quotation that was never sent exists for its seller only; the buyer has nothing to see yet.
  const rows = (quotes ?? []).filter((q) => q.current_version_id || myOrgIds.includes(q.seller_org_id as string));
  const versionIds = rows.flatMap((q) => (q.current_version_id ? [q.current_version_id as string] : []));
  const [versions, enquiries] = await Promise.all([
    versionIds.length ? db.from('quotation_versions').select('id, currency, total, valid_until').in('id', versionIds) : Promise.resolve({ data: [] }),
    rows.length ? db.from('enquiries').select('id, topic, buyer_org_id, seller_org_id').in('id', rows.map((q) => q.enquiry_id as string)) : Promise.resolve({ data: [] }),
  ]);
  const conversations = enquiries.data ?? [];
  const names = await listConversationNames(db, conversations, myOrgIds);
  const now = new Date();
  const listed = rows.map((q) => {
    const v = (versions.data ?? []).find((x) => x.id === q.current_version_id);
    return { q, v, status: v ? effectiveStatus(q.status as QuoteStatus, v.valid_until, now) : (q.status as QuoteStatus) };
  });
  const filter = wanted && Object.hasOwn(FILTERS, wanted) ? wanted : null;
  const shown = filter ? listed.filter((x) => FILTERS[filter]!.includes(x.status)) : listed;
  const tabs = [null, ...Object.keys(FILTERS)].map((key) => ({
    key,
    label: key === null ? t('deals.qfAll') : key === 'closed' ? t('deals.qfClosed') : t(`deals.qs_${key}`),
    n: key === null ? listed.length : listed.filter((x) => FILTERS[key]!.includes(x.status)).length,
  }));

  return (
    <div className="wide">
      <PageHeader title={t('work.quotations.title')} sub={t('work.quotations.sub')} breadcrumbs={{ label: t('deals.crumbLabel'), items: [{ label: t('work.tabs.messages'), href: '/enquiries' }, { label: t('work.quotations.title') }] }} />
      {rows.length === 0 ? (
        <EmptyState icon="file" title={t('work.quotations.empty')} text={t('work.quotations.emptyBody')} action={{ href: '/enquiries', label: t('work.tabs.messages') }} />
      ) : (
        <>
        <nav className="tabs-x" aria-label={t('deals.qfLabel')}>
          {tabs.map((tab) => (
            <Link key={tab.key ?? 'all'} href={tab.key ? `/enquiries/quotation?status=${tab.key}` : '/enquiries/quotation'} className="tab-x" aria-current={tab.key === filter ? 'page' : undefined}>
              {tab.label} <span className="tab-x-n">{tab.n}</span>
            </Link>
          ))}
        </nav>
        {shown.length === 0 ? <p className="mut" role="status">{t('deals.qfNone')}</p> : null}
        <ConversationFilter label={t('deals.qSearch')} noMatch={t('deals.qNoMatch')} inputId="quote-q">
        <ul className="qlist">
          {shown.map(({ q, v, status }) => {
            const e = conversations.find((x) => x.id === q.enquiry_id);
            // A quotation never sent has nothing to show yet: the seller continues it inside the conversation.
            const href = v ? `/enquiries/quotation/${q.id}` : `/enquiries/${q.enquiry_id}?edit=1`;
            const who = names.get(q.enquiry_id as string) ?? t('enq.customerHidden');
            const pal = paletteFor(who);
            const mine = myOrgIds.includes(q.seller_org_id as string);
            const title = e?.topic ?? t('work.quotations.title');
            return (
              <li key={q.id} className="rrow qrow" data-chat={`${title} ${who} ${quoteRef(q.id as string)} ${t(`deals.qs_${status}`)}`}>
                <span className="av qrow-av" style={{ background: pal.tint, color: pal.c1 }} aria-hidden="true">{initialsOf(who)}</span>
                <div className="qrow-main">
                  <h2><Link href={href}>{title}</Link></h2>
                  <p className="qrow-who"><span className="qrow-name">{who}</span> <span className="qrow-role">{mine ? t('work.quotations.sent') : t('work.quotations.received')}</span></p>
                  <p className="qrow-ref num">{quoteRef(q.id as string)}{v ? ` · ${t('work.quotations.validUntil', { date: fmt.dateTime(new Date(v.valid_until), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' }) })}` : ''}</p>
                </div>
                <div className="qrow-side">
                  {v ? <strong className="qrow-amount num">{money(v.currency, v.total)}</strong> : null}
                  <StatusIndicator label={t(`deals.qs_${status}`)} tone={TONE[status] ?? 'neutral'} />
                  <span className="qrow-cta" aria-hidden="true">{v ? t('work.quotations.open') : t('work.quotations.continue')} <Icon name="forward" size={16} /></span>
                </div>
              </li>
            );
          })}
        </ul>
        </ConversationFilter>
        </>
      )}
    </div>
  );
}
