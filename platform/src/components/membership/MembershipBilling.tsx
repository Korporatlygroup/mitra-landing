import { getTranslations } from 'next-intl/server';
import EmptyState from '@/components/shared/EmptyState';
import ResponsiveTable from '@/components/shared/ResponsiveTable';
import StatusBadge, { type BadgeTone } from '@/components/shared/StatusBadge';
import Icon, { type IconName } from '@/components/ui/Icon';
import type { MembershipActionKey } from '@/lib/membership/actions';
import type { BillingNotice, InvoiceView, MembershipBillingView, MembershipStatus } from '@/lib/membership/types';
import BillingActions, { type BillingActionItem } from './BillingActions';

const STATUS_TONE: Record<MembershipStatus, BadgeTone> = { beta_pending: 'gold', beta_active: 'green', active: 'green', past_due: 'red', canceled: 'neutral', expired: 'neutral' };
const INVOICE_TONE: Record<InvoiceView['status'], BadgeTone> = { paid: 'green', open: 'gold', failed: 'red', void: 'neutral', refunded: 'neutral' };

const fmtMoney = (currency: string, amount: number, locale: string) =>
  new Intl.NumberFormat(locale === 'ms' ? 'ms-MY' : locale === 'ta' ? 'ta-MY' : 'en-MY', { style: 'currency', currency, maximumFractionDigits: amount % 1 ? 2 : 0 }).format(amount);
const fmtDate = (iso: string | null, locale: string, fallback: string) => {
  if (!iso) return fallback;
  const d = new Date(`${iso}T00:00:00+08:00`);
  return Number.isNaN(d.getTime()) ? fallback : new Intl.DateTimeFormat(locale === 'ms' ? 'ms-MY' : locale === 'ta' ? 'ta-MY' : 'en-MY', { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' }).format(d);
};

/** Presentational Membership & Billing page body. Receives plain data; it never loads, computes or invents billing facts. */
export default async function MembershipBilling({ locale, view, notice, canManage, hasBusiness, pricingHref }: { locale: string; view: MembershipBillingView | null; notice: BillingNotice; canManage: boolean; hasBusiness: boolean; pricingHref: string }) {
  const t = await getTranslations({ locale, namespace: 'membershipBilling' });

  const noticeEl = notice ? (
    <div className={`mb-notice ${notice === 'success' ? 'ok' : notice === 'failed' ? 'bad' : ''}`} role={notice === 'failed' ? 'alert' : 'status'}>
      <Icon name={notice === 'success' ? 'check' : notice === 'failed' ? 'alert' : 'info'} size={20} />
      <div>
        <strong>{t(`${notice === 'cancelled' ? 'cancelled' : notice}Title`)}</strong>
        <p>{t(`${notice === 'cancelled' ? 'cancelled' : notice}Body`)}</p>
      </div>
    </div>
  ) : null;

  if (!hasBusiness) {
    return <>{noticeEl}<EmptyState icon="store" title={t('noOrgTitle')} text={t('noOrgText')} action={{ href: '/orgs', label: t('noOrgAction') }} /></>;
  }
  if (!view) {
    return <>{noticeEl}<EmptyState icon="star" title={t('emptyTitle')} text={t('emptyText')} action={{ href: pricingHref, label: t('emptyAction') }} /></>;
  }

  const none = t('none');
  const isBeta = view.status === 'beta_active' || view.status === 'beta_pending';
  const fee = view.currentFee === null ? none : fmtMoney(view.currency, view.currentFee, locale);
  const next = view.nextFee === null ? none : fmtMoney(view.currency, view.nextFee, locale);
  const endLabel = isBeta ? null : view.cancelAtPeriodEnd ? t('expires') : t('renews');

  const manage: BillingActionItem[] = [];
  if (isBeta) manage.push({ key: 'registerInterest', label: t('interest'), tone: 'secondary' });
  else {
    manage.push({ key: 'manageSubscription', label: t('manageSub'), tone: 'primary' }, { key: 'changePlan', label: t('changePlan') });
    if (!view.cancelAtPeriodEnd && view.status !== 'canceled' && view.status !== 'expired') manage.push({ key: 'cancelMembership', label: t('cancel'), tone: 'danger' });
  }
  const one = (key: MembershipActionKey, label: string): BillingActionItem[] => [{ key, label }];
  const cancelCopy = { title: t('cancelTitle'), body: t('cancelBody'), keep: t('cancelKeep'), confirm: t('cancelConfirm') };

  const rows = view.invoices.map((inv) => ({
    id: inv.id,
    cells: {
      number: <strong>{inv.number}</strong>,
      date: fmtDate(inv.date, locale, none),
      amount: inv.amountMinor === null ? none : fmtMoney(inv.currency, inv.amountMinor / 100, locale),
      status: <StatusBadge label={t(`i_${inv.status}`)} tone={INVOICE_TONE[inv.status]} />,
      download:
        inv.hostedUrl || inv.pdfUrl ? (
          <span className="mb-links">
            {inv.hostedUrl ? <a href={inv.hostedUrl} target="_blank" rel="noopener noreferrer" aria-label={`${t('view')}: ${inv.number}`}>{t('view')}</a> : null}
            {inv.pdfUrl ? <a href={inv.pdfUrl} target="_blank" rel="noopener noreferrer" aria-label={t('downloadLabel', { number: inv.number })}>{t('pdf')}</a> : null}
          </span>
        ) : (
          '-'
        ),
    },
  }));

  const card = (icon: IconName, title: string, body: React.ReactNode, foot?: React.ReactNode) => (
    <section className="mb-card" aria-label={title}>
      <h2 className="mb-card-title"><span aria-hidden="true"><Icon name={icon} size={18} /></span>{title}</h2>
      {body}
      {foot ? <div className="mb-card-foot">{foot}</div> : null}
    </section>
  );

  return (
    <div className="mb">
      {noticeEl}
      {view.status === 'past_due' ? <div className="mb-notice bad" role="alert"><Icon name="alert" size={20} /><div><strong>{t('s_past_due')}</strong><p>{t('failedBody')}</p></div></div> : null}
      {!canManage ? <p className="mb-viewonly"><Icon name="lock" size={16} /> {t('viewOnly')}</p> : null}

      <section className="mb-hero" aria-label={t('plan')}>
        <div className="mb-hero-main">
          <p className="mb-eyebrow">{t('plan')}</p>
          <h2 className="mb-plan">{t(view.plan)} <StatusBadge label={t(`s_${view.status}`)} tone={STATUS_TONE[view.status]} /></h2>
          <div className="mb-price">
            <span className="mb-price-n">{fee}</span>
            <span className="mb-price-u">{isBeta ? t('beta') : t('perYear')}</span>
          </div>
          {isBeta ? <p className="mb-note">{t('betaNote')}</p> : null}
          {view.cancelAtPeriodEnd ? <p className="mb-note warn">{t('cancelsOn')}</p> : null}
        </div>
        <dl className="mb-facts">
          <div><dt><Icon name="money" size={16} /> {isBeta ? t('next') : t('nextRenew')}</dt><dd>{view.cancelAtPeriodEnd ? none : next}</dd></div>
          <div><dt><Icon name="calendar" size={16} /> {t('start')}</dt><dd>{fmtDate(view.startDate, locale, none)}</dd></div>
          {endLabel ? <div><dt><Icon name="clock" size={16} /> {endLabel}</dt><dd>{fmtDate(view.endDate, locale, none)}</dd></div> : null}
        </dl>
        <div className="mb-hero-actions"><BillingActions items={manage} cancel={cancelCopy} disabled={!canManage} ariaLabel={t('manageTitle')} /></div>
      </section>

      <div className="mb-grid">
        {card(
          'money',
          t('pmTitle'),
          isBeta && view.paymentMethods.length === 0 ? (
            <p className="mb-muted">{t('pmBeta')}</p>
          ) : view.paymentMethods.length === 0 ? (
            <p className="mb-muted">{t('pmEmpty')}</p>
          ) : (
            <ul className="mb-pm">
              {view.paymentMethods.map((pm) => (
                <li key={pm.id}>
                  <span className="mb-pm-ico" aria-hidden="true"><Icon name="money" size={18} /></span>
                  <span><strong>{pm.brand} ···· {pm.last4}</strong>{pm.expiry ? <small>{t('pmExpires')} {pm.expiry}</small> : null}</span>
                  {pm.isDefault ? <StatusBadge label={t('pmDefault')} tone="brand" /> : null}
                </li>
              ))}
            </ul>
          ),
          isBeta ? null : <BillingActions items={one('managePaymentMethods', t('pmManage'))} cancel={cancelCopy} disabled={!canManage} ariaLabel={t('pmTitle')} />,
        )}
        {card(
          'file',
          t('biTitle'),
          view.billingInfo ? (
            <dl className="mb-bi">
              {([['biName', view.billingInfo.name], ['biEmail', view.billingInfo.email], ['biAddress', view.billingInfo.address], ['biTax', view.billingInfo.taxId]] as const).filter(([, v]) => v).map(([k, v]) => (
                <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>
              ))}
            </dl>
          ) : (
            <p className="mb-muted">{t('biEmpty')}</p>
          ),
          isBeta ? null : <BillingActions items={one('editBillingInfo', t('biEdit'))} cancel={cancelCopy} disabled={!canManage} ariaLabel={t('biTitle')} />,
        )}
      </div>

      <section className="mb-card" aria-label={t('hiTitle')}>
        <h2 className="mb-card-title"><span aria-hidden="true"><Icon name="list" size={18} /></span>{t('hiTitle')}</h2>
        <ResponsiveTable
          caption={t('hiCaption')}
          columns={[
            { key: 'number', label: t('cNumber'), primary: true },
            { key: 'date', label: t('cDate') },
            { key: 'amount', label: t('cAmount'), num: true },
            { key: 'status', label: t('cStatus') },
            { key: 'download', label: t('cDownload') },
          ]}
          rows={rows}
          empty={<p className="mb-muted">{t('hiEmpty')}</p>}
        />
      </section>
    </div>
  );
}
