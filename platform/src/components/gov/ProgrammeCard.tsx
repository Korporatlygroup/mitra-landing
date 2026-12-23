import { getFormatter, getTranslations } from 'next-intl/server';
import { saveMyProgrammeAction, unsaveMyProgrammeAction } from '@/app/[locale]/business-help/actions';
import QuickForm from '@/components/catalogue/QuickForm';
import Icon, { type IconName } from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import type { MatchResult } from '@/lib/gov-matching';
import type { Reason } from '@/lib/gov-relevance';
import { categoryOf, publicStatus, type Category } from '@/lib/gov-status';
import { formatRm, textLang } from '@/lib/gov-ui';
import ProgrammeMedia, { mediaType } from './ProgrammeMedia';
import StatusBadge from './StatusBadge';
import type { GovProgrammeRow } from '@/server/services/gov';

// Agency logos are shown only with permission, which INOK does not hold, so each card carries a category icon instead.
const ICONS: Record<Category, IconName> = { grants_funding: 'money', business_financing: 'trend', training: 'users', advisory: 'message', entrepreneurship: 'star', digital: 'globe', other: 'flag' };

/** A shorter heading for the card; the full official name stays on the detail page and in the link's accessible name. */
const shortName = (name: string) => (name.length > 48 ? name.replace(/\s*\([^()]*\)\s*$/, '') : name);

/**
 * One programme in a list: who offers it, what kind of help, how much, until when, one status and, for a signed-in business,
 * why it may be relevant. Only what the provider published is shown; a missing date is left out rather than listed as missing.
 */
export default async function ProgrammeCard({
  p,
  locale,
  match,
  orgId,
  signedIn,
  saved,
  reasons,
}: {
  p: GovProgrammeRow;
  locale: string;
  match?: MatchResult | null;
  orgId?: string | null;
  /** Saving is a personal bookmark: any signed-in person can do it, with or without a business. */
  signedIn?: boolean;
  saved?: boolean;
  /** Why this appears under "Recommended for me". */
  reasons?: Reason[];
}) {
  const t = await getTranslations({ locale, namespace: 'gov' });
  const fmt = await getFormatter({ locale });
  const label = (code: string, v: string) =>
    code === 'purpose' || code === 'type' ? t(`biz.interest.${v}`) : code === 'industry' ? t(`biz.industry.${v}`) : code === 'restricted' || v === 'green' ? t(`biz.group.${v}`) : code === 'focus' ? t(`biz.interest.${v}`) : code === 'market' ? (new Intl.DisplayNames([locale], { type: 'region' }).of(v) ?? v) : v;
  const date = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeZone: 'UTC' });
  const category = categoryOf(p);
  const money = ['grant', 'subsidy', 'financing'].includes(p.funding_type ?? '');
  const amount = p.amount_max
    ? p.amount_min && p.amount_min !== p.amount_max
      ? t('card.amountRange', { min: formatRm(p.amount_min), max: formatRm(p.amount_max) })
      : t('card.upTo', { max: formatRm(p.amount_max) })
    : money
      ? t('card.contactProvider')
      : null;
  const statusInput = { publication_state: 'published', verification_status: p.verification_status, application_status: p.application_status, closes_on: p.closes_on, is_stale: p.is_stale };
  const open = publicStatus(statusInput) !== 'closed';
  const to = `/business-help/${p.slug}${orgId ? `?org=${orgId}` : ''}`;
  return (
    <li className="ocard pcard" data-programme={p.slug}>
      <div className="pcard-media">
        <ProgrammeMedia type={mediaType('grant', p.funding_type)} path={`/business-help/${p.slug}`} title={p.name} summary={p.summary} provider={p.agency_name} locale={locale} />
      </div>
      <div className="pcard-head">
        <span className="pcard-ico" aria-hidden="true">
          <Icon name={ICONS[category]} size={20} />
        </span>
        <p className="pcard-agency">
          <span className="p5b-sr">{t('card.agency')}: </span>
          {p.agency_name}
        </p>
      </div>
      <h2 className="pcard-title">
        <Link href={to} locale={locale} title={p.name}>
          {shortName(p.name)}
        </Link>
      </h2>
      <p className="pcard-chips">
        <span className="chip-x brand">{p.funding_type ? t(`type.${p.funding_type}`) : t(`category.${category}`)}</span>
        <StatusBadge locale={locale} input={statusInput} />
        {p.attrs?.repayment_required === true ? <span className="chip-x gold">{t('biz.repayable')}</span> : null}
        {p.beneficiary_type === 'organisation' ? <span className="chip-x gold">{t('match.for_organisations')}</span> : null}
      </p>
      {amount ? <p className="pcard-amount">{amount}</p> : null}
      {p.summary ? (
        <p className="pcard-summary" lang={textLang(p.summary)}>
          {p.summary}
        </p>
      ) : null}
      {match ? (
        <p className="pcard-match" data-match={match.label}>
          {t(`match.${match.label}`)}
        </p>
      ) : null}
      {reasons?.length ? (
        <ul className="pcard-why" aria-label={t('biz.why')}>
          {reasons.map((r) => (
            <li key={r.code} data-reason={r.code}>
              {t(`biz.reason.${r.code}`, { values: 'values' in r ? r.values.map((v) => label(r.code, v)).join(', ') : '' })}
            </li>
          ))}
          {match?.missing.length ? <li data-reason="missing">{t('biz.reason.missing', { values: [...new Set(match.missing.map((m) => t(`match.field.${m}`)))].join(', ') })}</li> : null}
        </ul>
      ) : null}
      {p.closes_on && open ? <p className="pcard-deadline">{t('card.closes', { date: date(p.closes_on) })}</p> : null}
      <div className="ocard-foot">
        <Link href={to} locale={locale} className="btn btn-primary btn-sm">
          {t('card.details')}
          <span className="p5b-sr">: {p.name}</span>
        </Link>
        {signedIn ? (
          <QuickForm action={saved ? unsaveMyProgrammeAction : saveMyProgrammeAction} fields={{ programmeId: p.id }} label={saved ? t('card.remove') : t('card.save')} srName={p.name} />
        ) : null}
      </div>
    </li>
  );
}
