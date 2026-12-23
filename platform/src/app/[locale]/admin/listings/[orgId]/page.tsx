import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import CompletenessIndicator from '@/components/shared/CompletenessIndicator';
import StatusBadge from '@/components/shared/StatusBadge';
import Icon from '@/components/ui/Icon';
import ActionForm from '@/components/ActionForm';
import ListingView from '@/components/ListingView';
import { halalOf } from '@/lib/halal';
import StatusChip from '@/components/StatusChip';
import { Link } from '@/i18n/navigation';
import type { ListingLinks } from '@/lib/links';
import { pageTitle } from '@/lib/metadata';
import { uuidSchema } from '@/lib/schemas';
import { profileCompleteness } from '@/lib/profile-completeness';
import { requireModerator } from '@/server/reviewer';
import { getOwnerListing, listListingEvents } from '@/server/services/directory';
import { loadCompletenessInputs } from '@/server/services/profile-completeness';
import { listCategories } from '@/server/services/verification';
import { reviewListingAction, suspendListingAction } from '../actions';
import PageHeader from '@/components/shared/PageHeader';
import { draftMedia, ownerMedia } from '@/server/services/listing-media';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'adminList.reviewTitle');
}

export default async function AdminListingReviewPage({ params }: { params: Promise<{ locale: string; orgId: string }> }) {
  const { locale, orgId } = await params;
  if (!uuidSchema.safeParse(orgId).success) notFound();
  const { session, canReviewListings, canReadVerification } = await requireModerator(locale, `/admin/listings/${orgId}`);
  const t = await getTranslations({ locale });
  if (!canReviewListings) {
    return (
      <p role="alert" className="message message-error">
        {t('adminList.noAccess')}
      </p>
    );
  }
  const db = session.supabase;
  const [l, events, categories, media] = await Promise.all([getOwnerListing(db, orgId), listListingEvents(db, orgId, 20), listCategories(db), ownerMedia(db, orgId)]);
  if (!l) notFound();
  const inputs = (await loadCompletenessInputs(db, [l], canReadVerification)).get(l.org_id);
  const comp = profileCompleteness(inputs);
  const approvedDocs = inputs?.approvedDocuments;
  const ta = await getTranslations({ locale, namespace: 'adminUx.list' });
  const d = l.draft;
  const prof = d.profile;
  const cat = categories.find((c) => c.id === prof?.category_id) ?? null;
  const pending = l.review_status === 'pending_review';
  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orgId" value={orgId} />
    </>
  );

  return (
    <>
      <p>
        <Link href="/admin/listings" locale={locale}>
          {t('adminList.title')}
        </Link>
      </p>
      <PageHeader title={prof?.business_name ?? l.live_name ?? t('adminList.reviewTitle')} />
      <div className="adm-statuses" data-testid="listing-statuses">
        <div className="adm-status">
          <span>{t('p5admin.compl.column')}</span>
          <CompletenessIndicator result={comp} labels={{ complete: t('p5admin.compl.complete'), incomplete: t('p5admin.compl.incomplete'), prefix: t('p5admin.compl.prefix') }} />
          <small>{t('p5admin.compl.doneOf', { done: comp.done, total: comp.total })}</small>
        </div>
        <div className="adm-status">
          <span>{ta('verification')}</span>
          {approvedDocs === undefined ? (
            <span className="adm-muted">{ta('verificationHidden')}</span>
          ) : (
            <StatusBadge label={approvedDocs > 0 ? ta('verificationDocs', { n: approvedDocs }) : ta('verificationNone')} tone={approvedDocs > 0 ? 'green' : 'neutral'} />
          )}
          <small>{ta('verificationNote')}</small>
        </div>
        <div className="adm-status">
          <span>{ta('publication')}</span>
          <StatusChip
            status={pending ? 'needs_info' : l.live_status === 'published' ? 'approved' : l.live_status === 'suspended' ? 'rejected' : 'none'}
            label={t(`listing.live.${l.live_status}`)}
          />
          <small>{t(`listing.review.${l.review_status}`)}</small>
        </div>
      </div>
      <p className="muted">{t('adminList.privacyNote')}</p>

      <div className="adm-review">
        <div className="adm-review-main">
          <section className={`compl-panel compl-p-${comp.complete ? 'complete' : 'incomplete'}`} aria-labelledby="compl-h" data-testid="profile-completeness">
            <div className="compl-head">
              <h2 id="compl-h">{t('p5admin.compl.title')}</h2>
              <CompletenessIndicator
                result={comp}
                labels={{ complete: t('p5admin.compl.complete'), incomplete: t('p5admin.compl.incomplete'), prefix: t('p5admin.compl.prefix') }}
              />
            </div>
            <p className="compl-note">
              {t('p5admin.compl.doneOf', { done: comp.done, total: comp.total })}. {comp.complete ? t('p5admin.compl.completeNote') : t('p5admin.compl.incompleteNote')}
            </p>
            <ul className="compl-list">
              {comp.checks.map((c) => (
                <li key={c.key} className={c.ok ? 'ok' : 'gap'}>
                  <Icon name={c.ok ? 'check' : 'alert'} size={16} />
                  <span>
                    {t(`p5admin.compl.checks.${c.key}`)}
                    <span className="sr">: {c.ok ? t('p5admin.compl.met') : t('p5admin.compl.missing')}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {pending && prof ? (
            <section aria-labelledby="sub-h">
              <h2 id="sub-h">{t('adminList.submittedContent')}</h2>
              <div className="card" style={{ boxShadow: 'none' }}>
                <ListingView
                  locale={locale}
                  headingLevel={2}
                  media={draftMedia(media)}
                  data={{
                    name: prof.business_name,
                    category: cat,
                    categories: (prof.category_ids ?? []).map((id) => categories.find((c) => c.id === id)).filter((c) => c !== undefined),
                    category_other: prof.category_other,
                    halal: halalOf(prof.halal),
                    country: prof.country,
                    region: prof.region,
                    state: prof.state,
                    district: prof.district,
                    headline: d.headline ?? null,
                    description: d.description ?? null,
                    phone: d.show_phone ? (d.public_phone ?? null) : null,
                    email: d.show_email ? (d.public_email ?? null) : null,
                    links: d.links as ListingLinks | undefined,
                    hours: d.hours ?? null,
                    reviewed: [],
                    accepting_requests: l.accepting_requests,
                    service_details: d.services ?? [],
                    portfolio: d.portfolio ?? [],
                  }}
                />
              </div>
            </section>
          ) : (
            <section>
              <p style={{ margin: 0 }}>{t('adminList.nothingPending')}</p>
              {events[0] ? (
                <p className="adm-lastdecision" data-testid="last-decision">
                  {ta('lastDecision', { what: `${t(`listing.events.${events[0].event}`)}${events[0].details?.reason ? `: ${events[0].details.reason}` : ''}` })}
                </p>
              ) : null}
            </section>
          )}

          <section aria-labelledby="hist-h">
            <h2 id="hist-h">{ta('previousDecisions')}</h2>
            {events.length === 0 ? (
              <p>{t('adminList.noHistory')}</p>
            ) : (
              <ul className="timeline">
                {events.map((e) => (
                  <li key={e.id}>
                    {t(`listing.events.${e.event}`)}
                    {e.details?.reason ? `: ${e.details.reason}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <aside className="adm-review-aside" aria-label={t('adminList.decision')}>
          {pending && prof ? (
            <section aria-labelledby="dec-h">
              <h2 id="dec-h">{t('adminList.decision')}</h2>
              <ActionForm action={reviewListingAction} submitLabel={t('adminList.save')}>
                {hidden}
                <input type="hidden" name="expectedVersion" value={l.draft_version} />
                <fieldset>
                  <legend>{t('adminList.decisionLegend')}</legend>
                  {(['approve', 'request_changes', 'reject'] as const).map((x) => (
                    <div className="radio" key={x}>
                      <input id={`dec-${x}`} type="radio" name="decision" value={x} required />
                      <label htmlFor={`dec-${x}`}>{t(`adminList.decisions.${x}`)}</label>
                    </div>
                  ))}
                </fieldset>
                <div className="field">
                  <label htmlFor="reason">{t('adminList.reason')}</label>
                  <p className="hint">{t('adminList.reasonHint')}</p>
                  <textarea id="reason" name="reason" rows={4} maxLength={1000} />
                </div>
              </ActionForm>
            </section>
          ) : null}
          {l.live_status === 'published' || l.live_status === 'suspended' ? (
            <section aria-labelledby="sus-h">
              <h2 id="sus-h">{l.live_status === 'published' ? t('adminList.suspendTitle') : t('adminList.reinstateTitle')}</h2>
              <ActionForm
                action={suspendListingAction}
                submitLabel={l.live_status === 'published' ? t('adminList.suspend') : t('adminList.reinstate')}
                variant={l.live_status === 'published' ? 'danger' : 'primary'}
              >
                {hidden}
                <input type="hidden" name="mode" value={l.live_status === 'published' ? 'suspend' : 'reinstate'} />
                <div className="field">
                  <label htmlFor="sreason">{t('adminList.reason')}</label>
                  <textarea id="sreason" name="reason" rows={3} required minLength={5} maxLength={1000} />
                </div>
              </ActionForm>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
