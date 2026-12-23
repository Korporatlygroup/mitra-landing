import { getFormatter, getTranslations } from 'next-intl/server';
import { AdminPager, AdminSearch } from '@/components/admin/AdminListControls';
import CompletenessIndicator from '@/components/shared/CompletenessIndicator';
import DataTable from '@/components/shared/DataTable';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';
import StatusBadge, { type BadgeTone } from '@/components/shared/StatusBadge';
import TabsNav from '@/components/shared/TabsNav';
import { Link } from '@/i18n/navigation';
import { adminListState, adminSlice } from '@/lib/admin-list';
import { pageTitle } from '@/lib/metadata';
import { profileCompleteness } from '@/lib/profile-completeness';
import { requireModerator } from '@/server/reviewer';
import { listListingQueue, type OwnerListing } from '@/server/services/directory';
import { loadCompletenessInputs } from '@/server/services/profile-completeness';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'adminList.title');
}

const FILTERS = ['pending', 'live', 'suspended'] as const;
type Filter = (typeof FILTERS)[number];

/** Listing moderation: tabs per state, a table, and links to the related queues (reports, reviews, duplicates). */
export default async function AdminListingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const { session, canReviewListings, canReadVerification } = await requireModerator(locale, '/admin/listings');
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  if (!canReviewListings) {
    return (
      <>
        <PageHeader title={t('adminList.title')} />
        <p role="alert" className="message message-error">
          {t('adminList.noAccess')}
        </p>
      </>
    );
  }
  const filter: Filter = FILTERS.includes(sp.status as Filter) ? (sp.status as Filter) : 'pending';
  const all = await listListingQueue(session.supabase, filter);
  const nameOf = (l: OwnerListing) => l.draft.profile?.business_name ?? l.live_name ?? '-';
  const list = adminListState(sp);
  const shown = adminSlice(all, list, nameOf);
  const items = shown.rows;
  const inputs = await loadCompletenessInputs(session.supabase, items, canReadVerification);
  const ta = await getTranslations({ locale, namespace: 'adminUx.list' });
  const LIVE_TONE: Record<string, BadgeTone> = { published: 'green', suspended: 'red', unpublished: 'neutral', draft: 'neutral' };

  return (
    <>
      <PageHeader
        title={t('adminList.title')}
        sub={t('adminList.intro')}
        actions={
          <>
            <Link href="/admin/reports" locale={locale} className="btn btn-secondary btn-sm">
              {t('adminList.reportsLink')}
            </Link>
            <Link href="/admin/reviews" locale={locale} className="btn btn-secondary btn-sm">
              {t('p4.moderateReviews')}
            </Link>
            <Link href="/admin/duplicates" locale={locale} className="btn btn-secondary btn-sm">
              {t('dupAdmin.title')}
            </Link>
          </>
        }
      />
      <TabsNav label={t('adminList.filters')} items={FILTERS.map((f) => ({ href: `/admin/listings?status=${f}`, label: t(`adminList.filter.${f}`), active: f === filter }))} />
      <AdminSearch locale={locale} action="/admin/listings" q={list.q} total={shown.total} keep={{ status: filter }} />
      {shown.total === 0 ? (
        <EmptyState icon="store" title={t('adminList.empty')} text={t('adminList.intro')} />
      ) : (
        <DataTable
          caption={t('adminList.title')}
          columns={[
            { key: 'business', label: t('adminList.business') },
            { key: 'profile', label: t('p5admin.compl.column') },
            { key: 'verification', label: ta('verification') },
            { key: 'publication', label: ta('publication') },
            { key: 'when', label: t('adminList.when') },
            { key: 'action', label: t('adminList.open') },
          ]}
          rows={items.map((l) => ({
            id: l.org_id,
            cells: {
              business: <strong>{nameOf(l)}</strong>,
              profile: (() => {
                const c = profileCompleteness(inputs.get(l.org_id));
                return (
                  <span className="compl-cell">
                    <CompletenessIndicator result={c} labels={{ complete: t('p5admin.compl.complete'), incomplete: t('p5admin.compl.incomplete'), prefix: t('p5admin.compl.prefix') }} />
                    {c.complete ? null : <span className="compl-count">{t('p5admin.compl.missingCount', { count: c.missing.length })}</span>}
                  </span>
                );
              })(),
              verification: (() => {
                const n = inputs.get(l.org_id)?.approvedDocuments;
                if (n === undefined) return <span className="adm-muted">{ta('verificationHidden')}</span>;
                return <StatusBadge label={n > 0 ? ta('verificationDocs', { n }) : ta('verificationNone')} tone={n > 0 ? 'green' : 'neutral'} />;
              })(),
              publication: (
                <span className="compl-cell">
                  <StatusBadge label={t(`listing.live.${l.live_status}`)} tone={LIVE_TONE[l.live_status] ?? 'neutral'} />
                  <span className="adm-muted">{t(`listing.review.${l.review_status}`)}</span>
                </span>
              ),
              when: fmt.dateTime(new Date(filter === 'pending' && l.submitted_at ? l.submitted_at : l.updated_at), { dateStyle: 'medium', timeZone: 'UTC' }),
              action: (
                <Link href={`/admin/listings/${l.org_id}`} locale={locale} className="btn btn-secondary btn-sm">
                  {t('adminList.open')}
                </Link>
              ),
            },
          }))}
        />
      )}
      <AdminPager locale={locale} path="/admin/listings" page={shown.page} pages={shown.pages} params={{ status: filter, q: list.q }} />
    </>
  );
}
