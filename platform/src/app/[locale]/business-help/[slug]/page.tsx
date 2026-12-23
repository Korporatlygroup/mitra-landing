import { notFound } from 'next/navigation';
import type { CSSProperties } from 'react';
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
import { BadgeCheck, Banknote, Building2, CalendarClock, CalendarDays, CircleDollarSign, FileText, Gift, Info, Landmark, ListChecks, MapPin, Percent, RefreshCw, ScrollText, ShieldCheck, Users } from 'lucide-react';
import DocumentChecklist from '@/components/gov/DocumentChecklist';
import { RememberProgramme } from '@/components/gov/RecentlyViewed';
import DetailHero, { GdtSection } from '@/components/gov/DetailHero';
import { OfficialLink } from '@/components/gov/DetailLayout';
import { mediaType } from '@/components/gov/ProgrammeMedia';
import OpportunityItem, { STATUS_TONE } from '@/components/gov/OpportunityItem';
import { InfoList, InfoRow } from '@/components/shared/InfoRow';
import StatusIndicator from '@/components/shared/StatusIndicator';
import { fromProgramme, programmeKind, sortOpportunities } from '@/lib/gov-opportunities';
import { daysUntil } from '@/lib/gov-status';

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
  // The same wording as the catalogue card: a money programme with no published amount says to contact the provider.
  const nb = (v: string) => v.replace(/RM (\d)/g, 'RM\u00a0$1');
  const headline = amount ? nb(amount) : (['grant', 'subsidy', 'financing'].includes(d.funding_type ?? '') ? t('card.contactProvider') : null);
  const wording = textLang([d.description, ...(d.rules ?? []).map((r) => r.quote)].join(' '));
  const beneficiary = d.beneficiary_type ? t(`hub.card.beneficiary.${d.beneficiary_type}`) : null;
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
  const support = Boolean(amount || d.financing_rate || d.fees || d.repayment_required != null);
  const left = d.closes_on && shown !== 'closed' ? daysUntil(d.closes_on) : null;
  const clean = (v?: string[]) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : []);
  const steps = clean(p.content?.steps);
  const benefits = clean(p.content?.benefits);
  const conditions = clean(p.content?.conditions);
  const groups = (d.restricted_to ?? []).map((g) => t(`biz.group.${g}`));
  const activities = (d.funding_purposes ?? []).map((k) => t(`biz.interest.${k}`));
  const crumbs = [
    { label: t('hub.crumbHome'), href: '/' },
    { label: t('hub.crumb'), href: '/business-help' },
    ...(kind === 'resource' ? [] : [{ label: t(`hub.cat.${kind}`), href: `/business-help?cat=${kind}` }]),
    { label: p.name },
  ];
  const path = `/business-help/${p.slug}`;
  let n = 0;

  return (
    <>
      <RememberProgramme slug={p.slug} name={p.name} />
      <DetailHero
        locale={locale}
        crumbs={crumbs}
        crumbsLabel={t('hub.breadcrumb')}
        kindIcon={Landmark}
        kindLabel={d.funding_type === 'subsidy' ? t('hub.kind.subsidy') : t(`hub.kind.${kind}`)}
        status={<StatusIndicator label={t(`pstatus.${shown}`)} tone={STATUS_TONE[shown]} hiddenPrefix={`${t('card.status')}: `} />}
        title={p.name}
        provider={p.agency}
        providerIcon={Building2}
        providerLabel={t('card.agency')}
        facts={[
          ...(headline ? [{ icon: CircleDollarSign, label: t('hub.d.funding'), value: headline }] : []),
          ...(d.closes_on && shown !== 'closed'
            ? [{ icon: CalendarClock, label: t('hub.d.closes'), value: <>{date(d.closes_on)}{left !== null && left >= 0 && left <= 60 ? <small>{t('hub.d.daysLeft', { n: left })}</small> : null}</> }]
            : d.opens_on
              ? [{ icon: CalendarDays, label: t('hub.d.opens'), value: date(d.opens_on) }]
              : []),
          ...(beneficiary ? [{ icon: Users, label: t('detail.beneficiaryLabel'), value: beneficiary }] : []),
        ]}
        photoType={mediaType(kind, d.funding_type ?? null)}
        photoPath={path}
        photoText={[p.name, d.description?.slice(0, 160), p.agency].join(' ')}
      />
      {shown === 'closed' ? (
        <p className="message message-error" role="note">
          {t('detail.closedNote')}
        </p>
      ) : p.is_stale ? (
        <p className="banner" role="note">
          {t('detail.stale')}
        </p>
      ) : null}

      <div className="gdt-body">
        <aside className="gdt-panel gdt-in" aria-label={t('hub.d.summaryPanel')} style={{ '--i': 1 } as CSSProperties}>
          <div className="gdt-card">
            <div className="gdt-actions">
              {canApplyOnline ? (
                <OfficialLink href={apply} variant="primary" cta>
                  {t('detail.applyOfficial')}
                </OfficialLink>
              ) : info ? (
                <OfficialLink href={info} variant="primary" cta>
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
            {p.last_verified_at ? <p className="gdt-confirmed">{t('card.verified', { date: date(p.last_verified_at) })}</p> : null}
          </div>
        </aside>

        <div className="gdt-main">
          {d.description || d.opportunity_type ? (
          <GdtSection id="gov-offer-h" title={t('hub.d.overview')} icon={ScrollText} i={n++}>
            {d.description ? (
              <>
                {locale !== wording ? <span className="gdt-lang">{t('detail.originalWording', { language: t(`detail.lang.${wording}`) })}</span> : null}
                <p lang={wording}>{d.description}</p>
              </>
            ) : null}
            {d.opportunity_type ? (
              <ul className="gdt-tags" aria-label={t('hub.f.kind')}>
                <li>
                  <span className="chip-x brand">{t(`biz.kind.${d.opportunity_type}`)}</span>
                </li>
              </ul>
            ) : null}
          </GdtSection>
          ) : null}

          {support || activities.length || benefits.length ? (
            <GdtSection id="gov-money-h" title={t('hub.d.support')} icon={Gift} i={n++}>
              {support ? (
                <InfoList className="gdt-facts-list">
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
              ) : null}
              {benefits.length ? (
                <ul className="gdt-checks">
                  {benefits.map((b) => (
                    <li key={b} lang={textLang(b)}>
                      <Gift size={16} aria-hidden="true" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {activities.length ? (
                <>
                  <h3>{t('hub.d.activities')}</h3>
                  <ul className="gdt-tags">
                    {activities.map((a) => (
                      <li key={a}>
                        <span className="chip-x">{a}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </GdtSection>
          ) : null}

          {beneficiary || sectors.length || d.states?.length || groups.length ? (
            <GdtSection id="gov-who-h" title={t('hub.d.for')} icon={Users} i={n++}>
              <InfoList className="gdt-facts-list">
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
                {groups.length ? (
                  <InfoRow icon={ShieldCheck} label={t('hub.d.limitedTo')}>
                    {groups.join(', ')}
                  </InfoRow>
                ) : null}
              </InfoList>
              {d.beneficiary_type === 'organisation' ? (
                <p className="message" role="note">
                  {t('detail.organisationNote')}
                </p>
              ) : null}
            </GdtSection>
          ) : null}

          {d.rules?.length ? (
            <GdtSection id="gov-rules-h" title={t('hub.d.eligibility')} icon={BadgeCheck} i={n++}>
              <p className="muted">{t('detail.requirementsNote')}</p>
              <ul className="gdt-checks">
                {[...new Set(d.rules.map((r) => r.quote))].map((q) => (
                  <li key={q} lang={textLang(q)}>
                    <BadgeCheck size={16} aria-hidden="true" />
                    <span>{q}</span>
                  </li>
                ))}
              </ul>
            </GdtSection>
          ) : null}

          {/* The eligibility assessment stays: the indicative comparison for a business that answered, otherwise the way to start it. */}
          {match && org ? (
            <MatchExplanation match={match} locale={locale} orgId={org.org.id} />
          ) : (
            <GdtSection id="gov-check-h" title={t('card.check')} icon={ListChecks} i={n++}>
              <p id="gov-match">{t('opps.trackNeedsBusiness')}</p>
              <p className="muted">{t('match.disclaimer')}</p>
              <Link href="/orgs" locale={locale} className="btn btn-secondary">
                {t('find.noOrg')}
              </Link>
            </GdtSection>
          )}

          {d.documents?.length ? (
            <GdtSection id="gov-docs-h" title={t('hub.d.documents')} icon={FileText} i={n++}>
              <DocumentChecklist
                id={p.id}
                items={d.documents.map((q) => ({ text: q, lang: textLang(q) }))}
                labels={{ progress: t('hub.d.docsProgress', { done: '{done}', total: '{total}' }), hint: t('hub.d.docsHint') }}
              />
            </GdtSection>
          ) : null}

          {d.opens_on || d.closes_on || d.event_location ? (
            <GdtSection id="gov-dates-h" title={t('hub.d.dates')} icon={CalendarDays} i={n++}>
              <InfoList className="gdt-facts-list">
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
            </GdtSection>
          ) : null}

          <GdtSection id="gov-app-h" title={t('hub.d.howto')} icon={ListChecks} i={n++}>
            {steps.length ? (
              <ol className="gdt-steps" aria-label={t('hub.d.steps')}>
                {steps.map((x) => (
                  <li key={x} lang={textLang(x)}>
                    {x}
                  </li>
                ))}
              </ol>
            ) : (
              <p>{t(`detail.channel.${channel}`)}</p>
            )}
            {canApplyOnline ? (
              <div className="catalogue-action-row">
                <OfficialLink href={apply} variant="primary" cta>
                  {t('detail.applyLink')}
                </OfficialLink>
              </div>
            ) : null}
            <p className="muted">{t('detail.noCredentials')}</p>
            <h3>{t('card.help')}</h3>
            <p>{t('detail.helpBody')}</p>
          </GdtSection>

          {d.terms?.length || conditions.length ? (
            <GdtSection id="gov-terms-h" title={t('hub.d.terms')} icon={ScrollText} i={n++}>
              {conditions.length ? (
                <ul className="gdt-checks">
                  {conditions.map((c) => (
                    <li key={c} lang={textLang(c)}>
                      <ShieldCheck size={16} aria-hidden="true" />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {(d.terms ?? []).map((x) => (
                <details key={x.label} className="gdt-acc">
                  <summary lang={textLang(x.label)}>{x.label}</summary>
                  <p lang={textLang(x.text)}>{x.text}</p>
                </details>
              ))}
            </GdtSection>
          ) : null}

          <GdtSection id="gov-src-h" title={t('hub.d.sourceTitle')} icon={ShieldCheck} i={n++}>
            <p>
              {p.last_verified_at ? t('card.verified', { date: date(p.last_verified_at) }) : t('detail.notVerifiedYet')}
              {p.last_checked_at ? ` · ${t('card.checked', { date: date(p.last_checked_at) })}` : ''}
            </p>
            {info ? (
              <p>
                <OfficialLink href={info}>{t('detail.infoLink')}</OfficialLink>
              </p>
            ) : null}
            {missing.length ? (
              <div className="gdt-note" role="note" data-testid="not-published">
                <Info size={18} aria-hidden="true" />
                <div>
                  <strong>{t('hub.d.missingTitle')}</strong>
                  <p>{t('hub.d.missingText', { items: missing.map((m) => t(`hub.d.m.${m}`)).join(', ').replace(/^./, (c) => c.toUpperCase()) })}</p>
                </div>
              </div>
            ) : null}
          </GdtSection>
        </div>
      </div>

      {related.length ? (
        <section aria-labelledby="gov-rel-h" className="gdt-related">
          <h2 id="gov-rel-h">{t('hub.d.related')}</h2>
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
