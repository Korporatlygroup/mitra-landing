import StatusIndicator from '@/components/shared/StatusIndicator';
import { matchStatus } from '@/lib/gov-opportunities';
import { getFormatter, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { saveMyProgrammeAction, unsaveMyProgrammeAction } from '@/app/[locale]/business-help/actions';
import QuickForm from '@/components/catalogue/QuickForm';
import { AnnouncementCard, EventCard, FinancingCard, GrantCard, ResourceCard, TenderCard, TrainingCard, type BaseCard } from '@/components/shared/opportunity/cards';
import type { MatchResult } from '@/lib/gov-matching';
import type { Opportunity } from '@/lib/gov-opportunities';
import type { Reason } from '@/lib/gov-relevance';
import type { PublicStatus } from '@/lib/gov-status';
import { textLang } from '@/lib/gov-ui';
import { opportunityFormat } from './format';
import ProgrammeMedia, { mediaType } from './ProgrammeMedia';

export const STATUS_TONE: Record<PublicStatus, 'success' | 'warning' | 'info' | 'neutral'> = { open: 'success', closing_soon: 'warning', upcoming: 'info', check: 'neutral', closed: 'neutral' };

/**
 * One opportunity in a list, drawn with the card of its type. Only what the source published is shown: a missing fact is left out.
 * `reasons` and `match` appear only for a signed-in business that answered the matching questions.
 */
export default async function OpportunityItem({
  o,
  locale,
  layout = 'grid',
  saved,
  match,
  reasons,
  orgId,
  relevant,
  children,
}: {
  o: Opportunity;
  locale: string;
  layout?: 'grid' | 'list';
  saved?: boolean;
  match?: MatchResult | null;
  reasons?: Reason[];
  orgId?: string | null;
  relevant?: boolean;
  /** Extra content inside the card, such as the business's own tracking. */
  children?: ReactNode;
}) {
  const t = await getTranslations({ locale, namespace: 'gov' });
  const status = match ? matchStatus(match.label) : null;
  const fmt = opportunityFormat(await getFormatter({ locale }), locale);
  const p = o.programme;
  const amount = p?.amount_max
    ? p.amount_min && p.amount_min !== p.amount_max
      ? t('card.amountRange', { min: fmt.money(p.amount_min), max: fmt.money(p.amount_max) })
      : t('card.upTo', { max: fmt.money(p.amount_max) })
    : p && ['grant', 'subsidy', 'financing'].includes(p.funding_type ?? '')
      ? t('card.contactProvider')
      : null;
  const closes = o.closesOn && o.status !== 'closed' ? fmt.date(o.closesOn) : null;
  const eligibility = p?.beneficiary_type ? t(`hub.card.beneficiary.${p.beneficiary_type}`) : null;
  const label = (code: string, v: string) =>
    code === 'purpose' || code === 'type' || code === 'focus' ? t(`biz.interest.${v}`) : code === 'industry' ? t(`biz.industry.${v}`) : code === 'restricted' || v === 'green' ? t(`biz.group.${v}`) : code === 'market' ? fmt.country(v) : v;

  const extra =
    match || reasons?.length || relevant || children ? (
      <>
        {match ? (
          <div className="opc-match" data-match={match.label}>
            {status ? (
              <StatusIndicator label={t(`hub.w.s.${status}`)} tone={status === 'suitable' ? 'success' : status === 'unmet' ? 'danger' : 'warning'} />
            ) : (
              t(`match.${match.label}`)
            )}
          </div>
        ) : null}
        {relevant ? <p className="opc-match">{t('hub.card.relevant')}</p> : null}
        {reasons?.length ? (
          <ul className="opc-why" aria-label={t('biz.why')}>
            {reasons.map((r) => (
              <li key={r.code} data-reason={r.code}>
                {t(`biz.reason.${r.code}`, { values: 'values' in r ? r.values.map((v) => label(r.code, v)).join(', ') : '' })}
              </li>
            ))}
            {match?.missing.length ? <li data-reason="missing">{t('biz.reason.missing', { values: [...new Set(match.missing.map((m) => t(`match.field.${m}`)))].join(', ') })}</li> : null}
          </ul>
        ) : null}
        {children}
      </>
    ) : null;

  const base: BaseCard = {
    kindLabel: p?.funding_type === 'subsidy' ? t('hub.kind.subsidy') : t(`hub.kind.${o.kind}`),
    title: o.title,
    href: p && orgId ? `${o.href}?org=${orgId}` : o.href,
    provider: o.provider,
    providerLabel: p ? t('card.agency') : undefined,
    status: o.status ? { label: t(`pstatus.${o.status}`), tone: STATUS_TONE[o.status], prefix: `${t('card.status')}: `, code: o.status } : undefined,
    summary: o.summary,
    summaryLang: o.summary ? textLang(o.summary) : undefined,
    viewLabel: t('hub.view'),
    layout,
    extra,
    action: p ? <QuickForm action={saved ? unsaveMyProgrammeAction : saveMyProgrammeAction} fields={{ programmeId: p.id }} label={saved ? t('card.remove') : t('card.save')} srName={o.title} /> : null,
    data: p ? { 'data-programme': p.slug } : { 'data-opportunity': o.key },
    media: <ProgrammeMedia type={p ? mediaType(o.kind, p.funding_type) : mediaType(o.kind)} path={o.href} title={o.title} summary={o.summary} provider={o.provider} locale={locale} />,
  };

  switch (o.kind) {
    case 'grant':
      return <GrantCard {...base} funding={amount} closes={closes} eligibility={eligibility} labels={{ closes: t('hub.d.closes'), eligibility: t('hub.card.forWho') }} />;
    case 'financing':
      return (
        <FinancingCard
          {...base}
          amount={amount}
          terms={p?.attrs?.repayment_required === true ? t('biz.repayable') : p?.attrs?.repayment_required === false ? t('biz.notRepayable') : null}
          rate={p?.attrs?.financing_rate ?? null}
          closes={closes}
          labels={{ terms: t('hub.card.terms'), rate: t('hub.card.rate'), closes: t('hub.d.closes') }}
        />
      );
    case 'training':
      return (
        <TrainingCard
          {...base}
          subject={p?.attrs?.funding_purposes?.length ? p.attrs.funding_purposes.map((k) => t(`biz.interest.${k}`)).join(', ') : null}
          delivery={p?.attrs?.event_location ?? null}
          starts={o.startsOn ? fmt.date(o.startsOn) : null}
          closes={closes}
          labels={{ subject: t('hub.card.subject'), delivery: t('hub.card.delivery'), starts: t('hub.card.starts'), closes: t('hub.d.closes') }}
        />
      );
    case 'event':
      return (
        <EventCard
          {...base}
          dates={o.startsOn ? fmt.range(o.startsOn, o.endsOn) : null}
          location={[o.venue || t('hub.card.venueTba'), o.area, o.country && o.country !== 'MY' ? fmt.country(o.country) : null].filter(Boolean).join(', ')}
          labels={{ dates: t('hub.card.dates'), location: t('hub.card.location') }}
        />
      );
    case 'tender':
      return <TenderCard {...base} reference={o.key.slice(o.key.indexOf(':') + 1)} closes={o.closesAt ? fmt.dateTime(o.closesAt) : null} labels={{ reference: t('hub.card.reference'), closes: t('hub.d.closes') }} />;
    case 'announcement':
      return <AnnouncementCard {...base} issued={o.publishedOn ? fmt.date(o.publishedOn) : null} labels={{ issued: t('hub.card.issued') }} />;
    default:
      return <ResourceCard {...base} source={o.provider} access={t('hub.card.accessOnline')} labels={{ source: t('hub.card.source'), access: t('hub.card.access') }} />;
  }
}
