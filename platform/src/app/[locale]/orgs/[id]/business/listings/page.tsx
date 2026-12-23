import type { ReactNode } from 'react';
import { getFormatter, getTranslations } from 'next-intl/server';
import ActionForm from '@/components/ActionForm';
import ConfirmAction from '@/components/business/ConfirmAction';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';
import StatusBadge from '@/components/shared/StatusBadge';
import Icon from '@/components/ui/Icon';
import { initialsOf } from '@/components/ui/Tag';
import { Link } from '@/i18n/navigation';
import { listingPublication, matchesFilter, parseFilter, productPublication, PUBLICATION_FILTERS, PUBLICATION_TONE, type PublicationStatus } from '@/lib/business-ui';
import { catName } from '@/lib/category';
import { pageTitle } from '@/lib/metadata';
import { requireBusinessContext } from '@/server/business-context';
import { listOrgProducts } from '@/server/services/biz-products';
import { getOwnerListing, listListingEvents } from '@/server/services/directory';
import { getBusinessProfile, listCategories } from '@/server/services/verification';
import { acceptingAction, republishListingAction, submitListingAction, unpublishListingAction, withdrawListingAction } from '../listing/actions';
import { archiveProductAction, submitProductAction } from '../products/actions';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'uiBiz.listings.title');
}

interface Row {
  key: string;
  thumb: ReactNode;
  title: string;
  href: string;
  type: string;
  status: PublicationStatus;
  note?: string | null;
  updated: string;
  actions: ReactNode;
}

/**
 * Manage listings: the business page and every product or service in one table, because all of them follow the same rule (INOK
 * reviews a change before it is public). Only existing actions are offered; the database checks each one again.
 */
export default async function ManageListingsPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, id } = await params;
  const filter = parseFilter((await searchParams).status);
  const ctx = await requireBusinessContext(locale, id, '/listings');
  const db = ctx.session.supabase;
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  const u = (k: string, v?: Record<string, string | number>) => t(`uiBiz.listings.${k}`, v);
  const base = `/orgs/${id}/business`;
  const canPublish = ctx.perms.has('listing:publish');

  const [profile, listing, categories, products, events] = await Promise.all([
    getBusinessProfile(db, id),
    getOwnerListing(db, id),
    listCategories(db),
    ctx.canEdit ? listOrgProducts(db, id) : Promise.resolve([]),
    listListingEvents(db, id, 5),
  ]);
  const cat = categories.find((c) => c.id === profile?.category_id);
  const hidden = (extra: Record<string, string> = {}) => (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orgId" value={id} />
      {Object.entries(extra).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
    </>
  );

  const rows: Row[] = [];
  if (profile && listing) {
    const live = listing.live_status;
    const review = listing.review_status;
    const status = listingPublication(live, review, listing.live_version);
    rows.push({
      key: 'page',
      thumb: <span className="biz-thumb">{initialsOf(profile.business_name)}</span>,
      title: profile.business_name,
      href: `${base}/listing`,
      type: [u('typePage'), cat ? catName(locale, cat) : null].filter(Boolean).join(' · '),
      status,
      note:
        live === 'suspended'
          ? listing.suspended_reason
          : [review === 'changes_requested' || review === 'rejected' ? listing.review_reason : null, live === 'published' && review !== 'approved' ? u('liveKept') : null].filter(Boolean).join(' '),
      updated: listing.updated_at,
      actions: (
        <>
          {ctx.canEdit ? (
            <Link href={`${base}/listing`} className="btn btn-secondary btn-sm">
              {u('edit')}
            </Link>
          ) : null}
          <Link href={`${base}/listing/preview`} className="btn btn-secondary btn-sm">
            {u('preview')}
          </Link>
          {live === 'published' && listing.slug ? (
            <Link href={`/directory/${listing.slug}`} className="btn btn-secondary btn-sm">
              {u('view')}
            </Link>
          ) : null}
          {canPublish && review !== 'pending_review' && review !== 'approved' && live !== 'suspended' ? (
            <ActionForm action={submitListingAction} submitLabel={u('submit')} variant="secondary" className="inline-form">
              {hidden({ expectedVersion: String(listing.draft_version) })}
            </ActionForm>
          ) : null}
          {canPublish && review === 'pending_review' ? (
            <ConfirmAction action={withdrawListingAction} label={u('withdraw')} title={u('withdraw')} text={u('withdrawText')} confirmLabel={u('withdrawYes')} cancelLabel={u('cancel')} danger={false}>
              {hidden()}
            </ConfirmAction>
          ) : null}
          {canPublish && live === 'unpublished' && listing.live_version > 0 ? (
            <ActionForm action={republishListingAction} submitLabel={t('listing.republish')} variant="secondary" className="inline-form">
              {hidden()}
            </ActionForm>
          ) : null}
          {canPublish && live === 'published' ? (
            <ConfirmAction action={unpublishListingAction} label={u('unpublish')} title={u('unpublishTitle')} text={u('unpublishText')} confirmLabel={u('unpublishYes')} cancelLabel={u('cancel')}>
              {hidden()}
            </ConfirmAction>
          ) : null}
        </>
      ),
    });
  }
  for (const p of products) {
    rows.push({
      key: p.id,
      thumb: (
        <span className="biz-thumb">
          <Icon name={p.kind === 'service' ? 'settings' : 'box'} size={20} />
        </span>
      ),
      title: p.name,
      href: `${base}/products?edit=${p.id}`,
      type: p.kind === 'service' ? t('biz2.products.kService') : t('biz2.products.kProduct'),
      status: productPublication(p.status),
      note: p.review_note,
      updated: p.updated_at,
      actions: (
        <>
          <Link href={`${base}/products?edit=${p.id}`} className="btn btn-secondary btn-sm">
            {u('edit')}
            <span className="sr">: {p.name}</span>
          </Link>
          {p.status === 'draft' || p.status === 'changes_requested' ? (
            <ActionForm action={submitProductAction} submitLabel={t('biz2.products.submit')} variant="secondary" className="inline-form">
              {hidden({ id: p.id, version: String(p.version) })}
            </ActionForm>
          ) : null}
          <ConfirmAction action={archiveProductAction} label={u('archive')} title={u('archiveTitle', { name: p.name })} text={u('archiveText')} confirmLabel={u('archiveYes')} cancelLabel={u('cancel')}>
            {hidden({ id: p.id })}
          </ConfirmAction>
        </>
      ),
    });
  }
  const shown = rows.filter((r) => matchesFilter(r.status, filter));

  return (
    <div className="wide biz-listings">
      <PageHeader
        title={u('title')}
        sub={u('sub')}
        actions={
          ctx.canEdit && profile ? (
            <Link href={`${base}/products?new=1`} className="btn btn-primary">
              <Icon name="plus" size={18} stroke={2.2} />
              {u('create')}
            </Link>
          ) : undefined
        }
      />

      <details className="acard biz-how">
        <summary>{u('howTitle')}</summary>
        <ol>
          {(['how1', 'how2', 'how3', 'how4'] as const).map((k) => (
            <li key={k}>{u(k)}</li>
          ))}
        </ol>
      </details>

      {ctx.canEdit && !listing ? (
        <EmptyState icon="store" title={u('noPageTitle')} text={u('noPageText')} action={{ href: profile ? `${base}/listing` : `${base}/quickstart`, label: u('noPageAction') }} />
      ) : null}

      {rows.length > 0 ? (
        <>
          <nav aria-label={u('filterLabel')} className="biz-tabs">
            {PUBLICATION_FILTERS.map((f) => (
              <Link key={f} href={f === 'all' ? `${base}/listings` : `${base}/listings?status=${f}`} className="biz-tab" aria-current={f === filter ? 'true' : undefined}>
                {u(`filter.${f}`)} · {rows.filter((r) => matchesFilter(r.status, f)).length}
              </Link>
            ))}
          </nav>
          {shown.length === 0 ? (
            <p className="mut">{u('filterNone')}</p>
          ) : (
            <div className="table-wrap">
              <table className="stack biz-table">
                <thead>
                  <tr>
                    <th scope="col">{u('colListing')}</th>
                    <th scope="col">{t('biz2.products.colStatus')}</th>
                    <th scope="col">{u('colUpdated')}</th>
                    <th scope="col">{u('colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.key}>
                      <td data-label={u('colListing')}>
                        <div className="biz-cell">
                          <span aria-hidden="true">{r.thumb}</span>
                          <span>
                            {ctx.canEdit ? <Link href={r.href}>{r.title}</Link> : <strong>{r.title}</strong>}
                            <span className="mut">{r.type}</span>
                          </span>
                        </div>
                      </td>
                      <td data-label={t('biz2.products.colStatus')}>
                        <StatusBadge label={u(`status.${r.status}`)} tone={PUBLICATION_TONE[r.status]} />
                        {r.note ? <p className="mut biz-note">{r.note}</p> : null}
                      </td>
                      <td data-label={u('colUpdated')}>
                        <time dateTime={r.updated} className="biz-nowrap">{fmt.dateTime(new Date(r.updated), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' })}</time>
                      </td>
                      <td data-label={u('colActions')}>
                        <div className="biz-actions">{r.actions}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!canPublish ? <p className="muted">{t('listing.noPublishRight')}</p> : null}
        </>
      ) : null}

      {listing ? (
        <div className="xgrid xgrid-2" style={{ alignItems: 'start' }}>
          <section className="acard" aria-labelledby="acc-h">
            <h2 id="acc-h" className="biz-h2">
              {u('requestsTitle')}
            </h2>
            <p style={{ margin: 0 }}>{listing.accepting_requests ? t('listing.acceptingNow') : t('listing.busyNow')}</p>
            {ctx.canEdit ? (
              <ActionForm action={acceptingAction} submitLabel={listing.accepting_requests ? t('listing.setBusy') : t('listing.setOpen')} variant="secondary" className="inline-form">
                {hidden({ value: listing.accepting_requests ? 'false' : 'true' })}
              </ActionForm>
            ) : null}
          </section>
          {events.length > 0 ? (
            <section className="acard" aria-labelledby="hist-h">
              <h2 id="hist-h" className="biz-h2">
                {t('listing.historyTitle')}
              </h2>
              <ul className="timeline">
                {events.map((e) => (
                  <li key={e.id}>
                    {t(`listing.events.${e.event}`)}
                    {e.details?.reason ? `: ${e.details.reason}` : ''}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
