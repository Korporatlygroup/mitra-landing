import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { saveMyProgrammeAction, unsaveMyProgrammeAction } from '../actions';
import QuickForm from '@/components/catalogue/QuickForm';
import MatchExplanation from '@/components/gov/MatchExplanation';
import StatusBadge from '@/components/gov/StatusBadge';
import { Link } from '@/i18n/navigation';
import { matchProgramme } from '@/lib/gov-matching';
import { categoryOf, publicStatus } from '@/lib/gov-status';
import { eligibleAssistOrgs, formatRm, INDUSTRIES, safeHttpsUrl, textLang } from '@/lib/gov-ui';
import PublicOpportunityPreview, { previewMetadata } from '@/components/gov/PublicOpportunityPreview';
import { siteOrigin } from '@/lib/insights';
import { pageTitle } from '@/lib/metadata';
import { getPublicProgrammePreview } from '@/server/public-opportunities';
import { getMatchProfile, getGovProgramme, listMyGovSaved } from '@/server/services/gov';
import { listMyMemberships } from '@/server/services/orgs';
import { getOptionalUser, requireSession } from '@/server/session';
import PageHeader from '@/components/shared/PageHeader';

const SLUG = /^[a-z0-9-]{3,120}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  // The approved public fields only (the same for every visitor, crawlers included); the full detail needs an account.
  const preview = await getPublicProgrammePreview(slug);
  return preview ? previewMetadata(preview, siteOrigin()) : pageTitle(locale, 'gov.detail.official');
}

/**
 * Programme detail, for signed-in people (a signed-out visitor signs in and comes back here). INOK's own simple facts are kept apart from the agency's published words (shown in the original language,
 * never retranslated, and labelled as such). Application guidance matches the programme's published channel; INOK never submits an
 * application and never asks for a government-portal password. Anything the agency has not published reads "Not confirmed".
 */
export default async function ProgrammePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, slug } = await params;
  if (!SLUG.test(slug)) notFound();
  const sp = await searchParams;
  const t = await getTranslations({ locale, namespace: 'gov' });
  const fmt = await getFormatter({ locale });
  const date = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeZone: 'UTC' });
  const query = typeof sp.org === 'string' && UUID.test(sp.org) ? `?org=${sp.org}` : '';
  // Signed out: a public summary of the approved fields with the way in; signing in or registering returns to this exact address.
  if (!(await getOptionalUser()).user) {
    const preview = await getPublicProgrammePreview(slug);
    if (!preview) notFound();
    return <PublicOpportunityPreview locale={locale} item={preview} verifiedAt={preview.verifiedAt} next={`/${locale}/business-help/${slug}${query}`} />;
  }
  const { supabase, user } = await requireSession({ locale, path: `/business-help/${slug}${query}`, requireMfaIfNeeded: false });
  const res = await getGovProgramme(supabase, slug);
  if (!res.ok) notFound();
  const p = res.data;
  const d = p.data;

  const memberships = await listMyMemberships(supabase, user.id);
  const orgs = eligibleAssistOrgs(memberships);
  const wanted = typeof sp.org === 'string' && UUID.test(sp.org) ? sp.org : null;
  const org = (wanted ? orgs.find((m) => m.org.id === wanted) : null) ?? orgs[0] ?? null;
  const profileRes = org ? await getMatchProfile(supabase, org.org.id) : null;
  const profile = profileRes?.ok ? profileRes.data : null;
  const savedRes = await listMyGovSaved(supabase);
  const saved = Boolean(savedRes.ok && savedRes.data.some((s) => s.programme_id === p.id));
  const match = org
    ? matchProgramme(
        {
          verification_status: p.verification_status,
          application_status: p.application_status,
          is_stale: p.is_stale,
          funding_type: d.funding_type ?? null,
          closes_on: d.closes_on ?? null,
          beneficiary_type: d.beneficiary_type ?? null,
          info_url: d.info_url,
          data: { rules: d.rules ?? [] },
        },
        profile ?? {},
      )
    : null;
  const answered = Boolean(profile && (profile.business_size || profile.employees != null || profile.years_operating != null || profile.registration || profile.state));

  const statusInput = { verification_status: p.verification_status, application_status: p.application_status, closes_on: d.closes_on ?? null, is_stale: p.is_stale };
  const shown = publicStatus(statusInput);
  const apply = safeHttpsUrl(d.application_url);
  const info = safeHttpsUrl(d.info_url);
  const channel = d.application_channel && ['online', 'branch', 'form', 'enquiry', 'unknown'].includes(d.application_channel) ? d.application_channel : 'unknown';
  const amount = d.amount_max
    ? d.amount_min && d.amount_min !== d.amount_max
      ? t('card.amountRange', { min: formatRm(d.amount_min), max: formatRm(d.amount_max) })
      : t('card.upTo', { max: formatRm(d.amount_max) })
    : t('detail.notConfirmed');
  const notConfirmed = t('detail.notConfirmed');
  const wording = textLang([d.description, ...(d.rules ?? []).map((r) => r.quote)].join(' '));
  const beneficiary = d.beneficiary_type ? t(`detail.beneficiary.${d.beneficiary_type}`) : notConfirmed;
  const canApplyOnline = channel === 'online' && apply && shown !== 'closed';

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/business-help/find" locale={locale}>
            {t('detail.back')}
          </Link>
        }
        title={p.name}
        sub={`${t('card.agency')}: ${p.agency}`}
        actions={
          <>
            {org && answered ? (
              <a href="#gov-match" className="btn btn-secondary">
                {t('detail.checkButton')}
              </a>
            ) : org ? (
              <Link href={`/business-help/find?org=${org.org.id}`} locale={locale} className="btn btn-secondary">
                {t('detail.checkButton')}
              </Link>
            ) : (
              <Link href="/orgs" locale={locale} className="btn btn-secondary">
                {t('detail.checkButton')}
              </Link>
            )}
            <QuickForm
              action={saved ? unsaveMyProgrammeAction : saveMyProgrammeAction}
              fields={{ programmeId: p.id }}
              label={saved ? t('card.remove') : t('card.save')}
              srName={p.name}
            />
            {saved && org && shown !== 'closed' ? (
              <Link href="/business-help/saved" locale={locale} className="btn btn-secondary">
                {t('detail.reminder')}
              </Link>
            ) : null}
            {canApplyOnline ? (
              <a href={apply} className="btn btn-primary" target="_blank" rel="noopener noreferrer">
                {t('detail.applyOfficial')}
              </a>
            ) : info ? (
              <a href={info} className="btn btn-primary" target="_blank" rel="noopener noreferrer">
                {t('detail.infoLink')}
              </a>
            ) : null}
          </>
        }
      />
      <p className="pcard-chips" style={{ margin: '0 0 12px' }}>
        <span className="chip-x brand">{d.funding_type ? t(`type.${d.funding_type}`) : t(`category.${categoryOf({ category: d.category, funding_type: d.funding_type })}`)}</span>
        <StatusBadge locale={locale} input={statusInput} />
        {d.beneficiary_type === 'organisation' ? <span className="chip-x gold">{t('match.for_organisations')}</span> : null}
      </p>
      {shown === 'closed' ? (
        <p className="message message-error" role="note">
          {t('detail.closedNote')}
        </p>
      ) : p.is_stale ? (
        <p className="banner" role="note">
          {t('detail.stale')}
        </p>
      ) : null}

      <section aria-labelledby="gov-offer-h" className="card">
        <h2 id="gov-offer-h">{t('detail.offers')}</h2>
        <p className="muted">{t('detail.officialNote')}</p>
        <dl className="catalogue-facts">
          <dt>{t('detail.type')}</dt>
          <dd>{d.funding_type ? t(`type.${d.funding_type}`) : notConfirmed}</dd>
          {d.opportunity_type ? (
            <>
              <dt>{t('biz.fKind')}</dt>
              <dd>{t(`biz.kind.${d.opportunity_type}`)}</dd>
            </>
          ) : null}
          {d.funding_purposes?.length ? (
            <>
              <dt>{t('biz.fPurpose')}</dt>
              <dd>{d.funding_purposes.map((k) => t(`biz.interest.${k}`)).join(', ')}</dd>
            </>
          ) : null}
          {d.repayment_required != null ? (
            <>
              <dt>{t('admin.manual.repayment_required')}</dt>
              <dd>{t(d.repayment_required ? 'biz.repayable' : 'biz.notRepayable')}</dd>
            </>
          ) : null}
          {(['financing_rate', 'fees', 'event_location'] as const).map((k) =>
            d[k] ? (
              <div key={k} style={{ display: 'contents' }}>
                <dt>{t(`admin.manual.${k}`)}</dt>
                <dd lang={textLang(d[k])}>{d[k]}</dd>
              </div>
            ) : null,
          )}
          <dt>{t('card.amount')}</dt>
          <dd>{amount}</dd>
        </dl>
        {d.description ? (
          <>
            <h3>{t('detail.originalWording', { language: t(`detail.lang.${wording}`) })}</h3>
            <p lang={wording}>{d.description}</p>
            {locale !== wording ? <p className="muted">{t('detail.fallbackNote', { language: t(`detail.lang.${wording}`) })}</p> : null}
          </>
        ) : null}
      </section>

      <section aria-labelledby="gov-who-h">
        <h2 id="gov-who-h">{t('detail.whoFor')}</h2>
        <dl className="catalogue-facts">
          <dt>{t('detail.beneficiaryLabel')}</dt>
          <dd>{beneficiary}</dd>
          {d.sectors?.length ? (
            <>
              <dt>{t('detail.sectors')}</dt>
              <dd>{d.sectors.map((k) => ((INDUSTRIES as readonly string[]).includes(k) ? t(`biz.industry.${k}`) : k)).join(', ')}</dd>
            </>
          ) : null}
          {d.states?.length ? (
            <>
              <dt>{t('detail.states')}</dt>
              <dd>{d.states.join(', ')}</dd>
            </>
          ) : null}
        </dl>
        {d.beneficiary_type === 'organisation' ? (
          <p className="message" role="note">
            {t('detail.organisationNote')}
          </p>
        ) : null}
        <h3>{t('detail.requirements')}</h3>
        {d.rules?.length ? (
          <>
            <p className="muted">{t('detail.requirementsNote')}</p>
            <ul>
              {[...new Set(d.rules.map((r) => r.quote))].map((q) => (
                <li key={q} lang={textLang(q)}>
                  {q}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>{notConfirmed}</p>
        )}
      </section>

      {match && org ? (
        <MatchExplanation match={match} locale={locale} orgId={org.org.id} />
      ) : (
        <section aria-labelledby="gov-check-h" className="card" id="gov-match">
          <h2 id="gov-check-h">{t('card.check')}</h2>
          <p>{t('opps.trackNeedsBusiness')}</p>
          <p className="muted">{t('match.disclaimer')}</p>
          <Link href="/orgs" locale={locale} className="btn btn-secondary">
            {t('find.noOrg')}
          </Link>
        </section>
      )}

      <section aria-labelledby="gov-docs-h">
        <h2 id="gov-docs-h">{t('detail.documentsToPrepare')}</h2>
        {d.documents?.length ? (
          <ul>
            {d.documents.map((q) => (
              <li key={q} lang={textLang(q)}>
                {q}
              </li>
            ))}
          </ul>
        ) : (
          <p>{notConfirmed}</p>
        )}
      </section>

      <section aria-labelledby="gov-dates-h">
        <h2 id="gov-dates-h">{t('detail.dates')}</h2>
        <dl className="catalogue-facts">
          <dt>{t('detail.opensLabel')}</dt>
          <dd>{d.opens_on ? date(d.opens_on) : notConfirmed}</dd>
          <dt>{t('detail.closesLabel')}</dt>
          <dd>{d.closes_on ? date(d.closes_on) : notConfirmed}</dd>
        </dl>
        {d.terms?.length ? (
          <>
            <h3>{t('detail.terms')}</h3>
            <dl>
              {d.terms.map((x) => (
                <div key={x.label}>
                  <dt lang={textLang(x.label)}>{x.label}</dt>
                  <dd lang={textLang(x.text)}>{x.text}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : null}
      </section>

      <section aria-labelledby="gov-app-h" className="card">
        <h2 id="gov-app-h">{t('detail.howToApply')}</h2>
        <p>{t(`detail.channel.${channel}`)}</p>
        {canApplyOnline ? (
          <div className="catalogue-action-row">
            <a href={apply} className="btn btn-primary" target="_blank" rel="noopener noreferrer">
              {t('detail.applyLink')}
            </a>
          </div>
        ) : null}
        <p className="muted">{t('detail.noCredentials')}</p>
        <h3>{t('card.help')}</h3>
        <p>{t('detail.helpBody')}</p>
      </section>

      <section aria-labelledby="gov-src-h">
        <h2 id="gov-src-h">{t('detail.sourceTitle')}</h2>
        <p>
          {p.last_verified_at ? t('card.verified', { date: date(p.last_verified_at) }) : t('detail.notVerifiedYet')}
          {p.last_checked_at ? ` · ${t('card.checked', { date: date(p.last_checked_at) })}` : ''}
        </p>
        {info ? (
          <p>
            <a href={info} target="_blank" rel="noopener noreferrer">
              {t('detail.infoLink')}
            </a>
          </p>
        ) : null}
      </section>
    </>
  );
}
