import { getFormatter, getTranslations } from 'next-intl/server';
import { Fragment } from 'react';
import OpportunityItem from '@/components/gov/OpportunityItem';
import EmptyState from '@/components/shared/EmptyState';
import { fromProgramme, sortOpportunities, type Opportunity } from '@/lib/gov-opportunities';
import type { GovProgrammeRow } from '@/server/services/gov';
import { updateGovTrackingAction, unsaveGovProgrammeAction } from '../../actions';
import QuickForm from '@/components/catalogue/QuickForm';
import ActionForm from '@/components/ActionForm';
import { Link } from '@/i18n/navigation';
import { eligibleAssistOrgs, TRACKING_STATUSES } from '@/lib/gov-ui';
import { pageTitle } from '@/lib/metadata';
import { listAllGovProgrammes, listGovSaved, listMyGovSaved } from '@/server/services/gov';
import { requireSession } from '@/server/session';
import PageHeader from '@/components/shared/PageHeader';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'gov.saved.title');
}

const OUTCOMES = ['approved', 'declined', 'withdrawn', 'other'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Saved opportunities and the owner's own tracking. These statuses are self-reported and are never presented as agency updates. */
export default async function SavedPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const session = await requireSession({ locale, path: '/business-help/saved' });
  const t = await getTranslations({ locale, namespace: 'gov' });
  const fmt = await getFormatter({ locale });
  const orgs = eligibleAssistOrgs(session.memberships);
  const wanted = typeof sp.org === 'string' && UUID.test(sp.org) ? sp.org : null;
  const org = (wanted ? orgs.find((m) => m.org.id === wanted) : null) ?? orgs[0] ?? null;
  const res = org ? await listGovSaved(session.supabase, org.org.id) : null;
  const rows = res?.ok ? res.data : [];
  const mineRes = await listMyGovSaved(session.supabase);
  const mine = mineRes.ok ? mineRes.data : [];

  const allRes = await listAllGovProgrammes(session.supabase);
  const published = new Map((allRes.ok ? allRes.data : []).map((p) => [p.slug, p]));
  const tracked = new Map(rows.map((r) => [r.slug, r]));
  const bookmarked = new Set(mine.map((r) => r.programme_id));

  // One card per programme, whether it is the person's bookmark, the business's tracked one, or both.
  const items: Opportunity[] = sortOpportunities(
    [...new Map([...mine, ...rows].map((r) => [r.slug, r])).values()].map((r) =>
      fromProgramme(
        published.get(r.slug) ??
          ({
            id: r.programme_id, slug: r.slug, name: r.name, agency_name: r.agency_name, funding_type: r.funding_type, application_status: r.application_status as GovProgrammeRow['application_status'],
            closes_on: r.closes_on, is_stale: r.is_stale, verification_status: 'verification_status' in r ? r.verification_status : 'verified', summary: null, sectors: [], states: [], attrs: {}, rules: [],
            amount_min: null, amount_max: null, opens_on: null, last_checked_at: r.last_checked_at, last_verified_at: r.last_verified_at, beneficiary_type: null,
          } as unknown as GovProgrammeRow),
      ),
    ),
    'closing',
  );
  const nextClosing = items.find((o) => o.closesOn && o.status !== 'closed')?.closesOn;
  const date = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeZone: 'UTC' });

  return (
    <>
      <PageHeader
        breadcrumbs={{ label: t('hub.breadcrumb'), items: [{ label: t('hub.crumbHome'), href: '/' }, { label: t('hub.crumb'), href: '/business-help' }, { label: t('hub.savedTitle') }] }}
        title={t('hub.savedTitle')}
        sub={t('hub.savedIntro')}
      />
      <p className="muted">{t('saved.note')}</p>
      {nextClosing ? <p className="opp-count">{t('hub.savedUpcoming', { date: date(nextClosing) })}</p> : null}
      {!org ? (
        <p>
          <Link href="/orgs" locale={locale}>
            {t('opps.trackNeedsBusiness')}
          </Link>
        </p>
      ) : null}
      {items.length === 0 ? (
        <EmptyState icon="bookmark" title={t('hub.savedEmptyTitle')} text={t('hub.savedEmptyText')} action={{ href: '/business-help', label: t('opps.browse') }} />
      ) : (
        <ul className="oppgrid">
          {items.map((o) => {
            const r = o.programme ? tracked.get(o.programme.slug) : undefined;
            return (
              <OpportunityItem key={o.key} o={o} locale={locale} orgId={r ? org?.org.id : null} saved={bookmarked.has(o.key)}>
                {r && org ? (
                  <>
                    {r.rules_changed ? (
                      <p className="message message-error" role="note">
                        {t('saved.changed')}
                      </p>
                    ) : null}
                    {r.publication_state !== 'published' ? (
                      <p className="message message-error" role="note">
                        {t('saved.unavailable')}
                      </p>
                    ) : r.is_stale ? (
                      <p className="muted">{t('card.stale')}</p>
                    ) : null}
                    <details className="trk">
                      <summary>
                        {t('hub.tracking')}: {t(`saved.status.${r.tracking_status}`)}
                        <span className="sr">: {r.name}</span>
                      </summary>
                      <p className="muted">{t('saved.reportedNote')}</p>
                      <ActionForm action={updateGovTrackingAction} submitLabel={t('saved.update')} variant="secondary">
                        {/* The fields are keyed by the stored version: after a save they are rebuilt from the refreshed row, so a runtime that delivers the
                            refreshed page after React has reset the form (seen on Cloudflare Workers) cannot leave the old stage showing. The form itself
                            (and its "Updated." message) is not remounted. */}
                        <Fragment key={`${r.programme_id}:${r.version}`}>
                          {r.rules_changed ? (
                            <div className="field field-check">
                              <input id={`ms-${r.slug}`} type="checkbox" name="markSeen" />
                              <label htmlFor={`ms-${r.slug}`}>{t('saved.markSeen')}</label>
                            </div>
                          ) : null}
                          <input type="hidden" name="orgId" value={org.org.id} />
                          <input type="hidden" name="programmeId" value={r.programme_id} />
                          <input type="hidden" name="version" value={String(r.version)} />
                          <div className="field">
                            <label htmlFor={`st-${r.slug}`}>{t('saved.statusLabel')}</label>
                            <select id={`st-${r.slug}`} name="tracking_status" defaultValue={r.tracking_status}>
                              {TRACKING_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {t(`saved.status.${s}`)}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="field">
                            <label htmlFor={`ap-${r.slug}`}>{t('saved.appliedOn')}</label>
                            <input id={`ap-${r.slug}`} name="applied_on" type="date" defaultValue={r.applied_on ?? ''} />
                          </div>
                          <div className="field">
                            <label htmlFor={`oc-${r.slug}`}>{t('saved.outcomeLabel')}</label>
                            <select id={`oc-${r.slug}`} name="outcome" defaultValue={r.outcome ?? ''}>
                              <option value="">—</option>
                              {OUTCOMES.map((x) => (
                                <option key={x} value={x}>
                                  {t(`saved.outcome.${x}`)}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="field">
                            <label htmlFor={`rm-${r.slug}`}>{t('saved.reminder')}</label>
                            <input id={`rm-${r.slug}`} name="reminder_on" type="date" defaultValue={r.reminder_on ?? ''} />
                          </div>
                          <div className="field">
                            <label htmlFor={`nt-${r.slug}`}>{t('saved.notes')}</label>
                            <textarea id={`nt-${r.slug}`} name="note" maxLength={500} rows={2} defaultValue={r.note ?? ''} />
                          </div>
                        </Fragment>
                      </ActionForm>
                      <p>
                        <Link href={`/business-help/${r.slug}?org=${org.org.id}#gov-app-h`} locale={locale}>
                          {t('saved.officialInstructions')}
                          <span className="sr">: {r.name}</span>
                        </Link>
                      </p>
                      <QuickForm action={unsaveGovProgrammeAction} fields={{ orgId: org.org.id, programmeId: r.programme_id }} label={t('card.remove')} srName={r.name} />
                    </details>
                  </>
                ) : null}
              </OpportunityItem>
            );
          })}
        </ul>
      )}
    </>
  );
}
