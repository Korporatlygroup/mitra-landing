import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { saveMyProgrammeAction, unsaveMyProgrammeAction } from '../actions';
import QuickForm from '@/components/catalogue/QuickForm';
import MatchExplanation from '@/components/gov/MatchExplanation';
import { Link } from '@/i18n/navigation';
import { matchProgramme } from '@/lib/gov-matching';
import { publicStatus } from '@/lib/gov-status';
import { eligibleAssistOrgs, formatRm, INDUSTRIES, safeHttpsUrl, textLang } from '@/lib/gov-ui';
import OpportunityPreview, { previewMetadata } from '@/components/opportunities/OpportunityPreview';
import { siteOrigin } from '@/lib/insights';
import { pageTitle } from '@/lib/metadata';
import { getPublicProgrammePreview } from '@/server/public-opportunities';
import { getMatchProfile, getGovProgramme, listAllGovProgrammes, listMyGovSaved } from '@/server/services/gov';
import { listMyMemberships } from '@/server/services/orgs';
import { getOptionalUser, requireSession } from '@/server/session';
import PageHeader from '@/components/shared/PageHeader';
import { BadgeCheck, Banknote, Building2, CalendarClock, CalendarDays, CircleDollarSign, Info, Landmark, MapPin, Percent, RefreshCw, Users } from 'lucide-react';
import DetailLayout, { DetailSection, OfficialLink } from '@/components/gov/DetailLayout';
import OpportunityItem, { STATUS_TONE } from '@/components/gov/OpportunityItem';
import { InfoList, InfoRow } from '@/components/shared/InfoRow';
import StatusIndicator from '@/components/shared/StatusIndicator';
import { fromProgramme, programmeKind, sortOpportunities } from '@/lib/gov-opportunities';

const SLUG = /^[a-z0-9-]{3,120}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  // The approved public fields only (the same for every visitor, crawlers included); the full detail needs an account.
  const preview = await getPublicProgrammePreview(slug);
  return preview ? previewMetadata(preview, locale, siteOrigin()) : pageTitle(locale, 'gov.detail.official');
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
    return <OpportunityPreview locale={locale} item={preview} verifiedAt={preview.verifiedAt} next={`/${locale}/business-help/${slug}${query}`} />;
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
    : null;
  const wording = textLang([d.description, ...(d.rules ?? []).map((r) => r.quote)].join(' '));
  const beneficiary = d.beneficiary_type ? t(`detail.beneficiary.${d.beneficiary_type}`) : null;
  const canApplyOnline = channel === 'online' && apply && shown !== 'closed';

  const kind = programmeKind({ funding_type: d.funding_type ?? null, attrs: d });
  const listRes = await listAllGovProgrammes(supabase);
  const savedIds = new Set(savedRes.ok ? savedRes.data.map((s) => s.programme_id) : []);
  // Related: same agency first, then the same type; closed ones are left out.
  const related = sortOpportunities(
    (listRes.ok ? listRes.data : []).filter((x) => x.id !== p.id).map((x) => fromProgramme(x)).filter((o) => o.status !== 'closed' && (o.provider === p.agency || o.kind === kind)),
    'closing',
  )
    .sort((a, b) => Number(b.provider === p.agency) - Number(a.provider === p.agency))
    .slice(0, 3);
  const sectors = d.sectors?.map((k) => ((INDUSTRIES as readonly string[]).includes(k) ? t(`biz.industry.${k}`) : k)) ?? [];
  // What the provider did not publish, told once instead of as rows of "not confirmed".
  const missing = [
    !amount && ['grant', 'subsidy', 'financing'].includes(d.funding_type ?? '') ? 'amount' : null,
    !d.documents?.length ? 'documents' : null,
    !d.rules?.length ? 'requirements' : null,
    !d.opens_on ? 'opens' : null,
    !d.closes_on ? 'closes' : null,
    !beneficiary ? 'beneficiary' : null,
  ].filter((v): v is string => Boolean(v));
  const agencySource = { label: t('hub.prov.agency'), tone: 'agency' as const };
  const support = Boolean(amount || d.financing_rate || d.fees || d.repayment_required != null);
  const crumbs = {
    label: t('hub.breadcrumb'),
    items: [
      { label: t('hub.crumbHome'), href: '/' },
      { label: t('hub.crumb'), href: '/business-help' },
      ...(kind === 'resource' ? [] : [{ label: t(`hub.cat.${kind}`), href: `/business-help?cat=${kind}` }]),
      { label: p.name },
    ],
  };

  const panel = (
    <div className="dtl-card">
      <p className="dtl-kind">{d.funding_type ? t(`type.${d.funding_type}`) : t(`hub.kind.${kind}`)}</p>
      <StatusIndicator label={t(`pstatus.${shown}`)} tone={STATUS_TONE[shown]} hiddenPrefix={`${t('card.status')}: `} />
      <InfoList>
        {amount ? (
          <InfoRow icon={CircleDollarSign} label={t('hub.d.funding')}>
            {amount}
          </InfoRow>
        ) : null}
        {d.closes_on ? (
          <InfoRow icon={CalendarClock} label={t('hub.d.closes')}>
            {date(d.closes_on)}
          </InfoRow>
        ) : null}
        <InfoRow icon={Landmark} label={t('hub.d.provider')}>
          {p.agency}
        </InfoRow>
      </InfoList>
      <div className="dtl-actions">
        {canApplyOnline ? (
          <OfficialLink href={apply} variant="primary">
            {t('detail.applyOfficial')}
          </OfficialLink>
        ) : info ? (
          <OfficialLink href={info} variant="primary">
            {t('hub.d.visit')}
          </OfficialLink>
        ) : null}
        {org && answered ? (
          <a href="#gov-match" className="btn btn-secondary">
            {t('hub.d.check')}
          </a>
        ) : (
          <Link href={org ? `/business-help/find?org=${org.org.id}` : '/orgs'} locale={locale} className="btn btn-secondary">
            {t('hub.d.check')}
          </Link>
        )}
        <QuickForm action={saved ? unsaveMyProgrammeAction : saveMyProgrammeAction} fields={{ programmeId: p.id }} label={saved ? t('card.remove') : t('card.save')} srName={p.name} />
        {saved && org && shown !== 'closed' ? (
          <Link href="/business-help/saved" locale={locale} className="btn btn-ghost">
            {t('detail.reminder')}
          </Link>
        ) : null}
      </div>
    </div>
  );

  return (
    <>
      <PageHeader breadcrumbs={crumbs} title={p.name} sub={`${t('card.agency')}: ${p.agency}`} />
      {shown === 'closed' ? (
        <p className="message message-error" role="note">
          {t('detail.closedNote')}
        </p>
      ) : p.is_stale ? (
        <p className="banner" role="note">
          {t('detail.stale')}
        </p>
      ) : null}

      <DetailLayout panel={panel} panelLabel={t('hub.d.summaryPanel')}>
        <DetailSection id="gov-offer-h" title={t('hub.d.overview')} source={agencySource}>
          {d.description ? (
            <>
              <h3>{t('detail.originalWording', { language: t(`detail.lang.${wording}`) })}</h3>
              <p lang={wording}>{d.description}</p>
              {locale !== wording ? <p className="muted">{t('detail.fallbackNote', { language: t(`detail.lang.${wording}`) })}</p> : null}
            </>
          ) : null}
          {d.funding_purposes?.length || d.opportunity_type ? (
            <p className="dtl-tags">
              {d.opportunity_type ? <span className="chip-x brand">{t(`biz.kind.${d.opportunity_type}`)}</span> : null}
              {(d.funding_purposes ?? []).map((k) => (
                <span key={k} className="chip-x">
                  {t(`biz.interest.${k}`)}
                </span>
              ))}
            </p>
          ) : null}
        </DetailSection>

        {support ? (
          <DetailSection id="gov-money-h" title={t('hub.d.support')} source={agencySource}>
            <InfoList className="dtl-facts">
              {amount ? (
                <InfoRow icon={Banknote} label={t('card.amount')}>
                  {amount}
                </InfoRow>
              ) : null}
              {d.repayment_required != null ? (
                <InfoRow icon={RefreshCw} label={t('admin.manual.repayment_required')}>
                  {t(d.repayment_required ? 'biz.repayable' : 'biz.notRepayable')}
                </InfoRow>
              ) : null}
              {d.financing_rate ? (
                <InfoRow icon={Percent} label={t('admin.manual.financing_rate')}>
                  <span lang={textLang(d.financing_rate)}>{d.financing_rate}</span>
                </InfoRow>
              ) : null}
              {d.fees ? (
                <InfoRow icon={CircleDollarSign} label={t('admin.manual.fees')}>
                  <span lang={textLang(d.fees)}>{d.fees}</span>
                </InfoRow>
              ) : null}
            </InfoList>
          </DetailSection>
        ) : null}

        {beneficiary || sectors.length || d.states?.length ? (
          <DetailSection id="gov-who-h" title={t('hub.d.for')} source={agencySource}>
            <InfoList className="dtl-facts">
              {beneficiary ? (
                <InfoRow icon={Users} label={t('detail.beneficiaryLabel')}>
                  {beneficiary}
                </InfoRow>
              ) : null}
              {sectors.length ? (
                <InfoRow icon={Building2} label={t('detail.sectors')}>
                  {sectors.join(', ')}
                </InfoRow>
              ) : null}
              {d.states?.length ? (
                <InfoRow icon={MapPin} label={t('detail.states')}>
                  {d.states.join(', ')}
                </InfoRow>
              ) : null}
            </InfoList>
            {d.beneficiary_type === 'organisation' ? (
              <p className="message" role="note">
                {t('detail.organisationNote')}
              </p>
            ) : null}
          </DetailSection>
        ) : null}

        {d.rules?.length ? (
          <DetailSection id="gov-rules-h" title={t('hub.d.eligibility')} source={agencySource}>
            <p className="muted">{t('detail.requirementsNote')}</p>
            <ul className="dtl-list">
              {[...new Set(d.rules.map((r) => r.quote))].map((q) => (
                <li key={q} lang={textLang(q)}>
                  <BadgeCheck size={16} aria-hidden="true" />
                  <span>{q}</span>
                </li>
              ))}
            </ul>
          </DetailSection>
        ) : null}

        {match && org ? (
          <MatchExplanation match={match} locale={locale} orgId={org.org.id} />
        ) : (
          <DetailSection id="gov-check-h" title={t('card.check')} source={{ label: t('hub.prov.inok'), tone: 'inok' }}>
            <p id="gov-match">{t('opps.trackNeedsBusiness')}</p>
            <p className="muted">{t('match.disclaimer')}</p>
            <Link href="/orgs" locale={locale} className="btn btn-secondary">
              {t('find.noOrg')}
            </Link>
          </DetailSection>
        )}

        {d.documents?.length ? (
          <DetailSection id="gov-docs-h" title={t('hub.d.documents')} source={agencySource}>
            <ul>
              {d.documents.map((q) => (
                <li key={q} lang={textLang(q)}>
                  {q}
                </li>
              ))}
            </ul>
          </DetailSection>
        ) : null}

        {d.opens_on || d.closes_on || d.event_location ? (
          <DetailSection id="gov-dates-h" title={t('hub.d.dates')} source={agencySource}>
            <InfoList className="dtl-facts">
              {d.opens_on ? (
                <InfoRow icon={CalendarDays} label={t('detail.opensLabel')}>
                  {date(d.opens_on)}
                </InfoRow>
              ) : null}
              {d.closes_on ? (
                <InfoRow icon={CalendarClock} label={t('detail.closesLabel')}>
                  {date(d.closes_on)}
                </InfoRow>
              ) : null}
              {d.event_location ? (
                <InfoRow icon={MapPin} label={t('admin.manual.event_location')}>
                  <span lang={textLang(d.event_location)}>{d.event_location}</span>
                </InfoRow>
              ) : null}
            </InfoList>
          </DetailSection>
        ) : null}

        <DetailSection id="gov-app-h" title={t('hub.d.howto')}>
          <p>{t(`detail.channel.${channel}`)}</p>
          {canApplyOnline ? (
            <div className="catalogue-action-row">
              <OfficialLink href={apply} variant="primary">
                {t('detail.applyLink')}
              </OfficialLink>
            </div>
          ) : null}
          <p className="muted">{t('detail.noCredentials')}</p>
          <h3>{t('card.help')}</h3>
          <p>{t('detail.helpBody')}</p>
        </DetailSection>

        {d.terms?.length ? (
          <DetailSection id="gov-terms-h" title={t('hub.d.terms')} source={agencySource}>
            {d.terms.map((x) => (
              <details key={x.label} className="dtl-acc">
                <summary lang={textLang(x.label)}>{x.label}</summary>
                <p lang={textLang(x.text)}>{x.text}</p>
              </details>
            ))}
          </DetailSection>
        ) : null}

        {missing.length ? (
          <div className="dtl-missing" role="note" data-testid="not-published">
            <Info size={18} aria-hidden="true" />
            <div>
              <strong>{t('hub.d.missingTitle')}</strong>
              <p>{t('hub.d.missingText', { items: missing.map((m) => t(`hub.d.m.${m}`)).join(', ') })}</p>
            </div>
          </div>
        ) : null}

        <DetailSection id="gov-src-h" title={t('hub.d.sourceTitle')}>
          <p>
            {p.last_verified_at ? t('card.verified', { date: date(p.last_verified_at) }) : t('detail.notVerifiedYet')}
            {p.last_checked_at ? ` · ${t('card.checked', { date: date(p.last_checked_at) })}` : ''}
          </p>
          {info ? (
            <p>
              <OfficialLink href={info}>{t('detail.infoLink')}</OfficialLink>
            </p>
          ) : null}
        </DetailSection>
      </DetailLayout>

      {related.length ? (
        <section aria-labelledby="gov-rel-h">
          <h2 id="gov-rel-h" className="opp-group">
            {t('hub.d.related')}
          </h2>
          <ul className="oppgrid">
            {related.map((o) => (
              <OpportunityItem key={o.key} o={o} locale={locale} saved={Boolean(o.programme && savedIds.has(o.programme.id))} orgId={org?.org.id} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
