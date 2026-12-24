import { getTranslations } from 'next-intl/server';
import PageHeader from '@/components/shared/PageHeader';
import TicketRows from '@/components/support/TicketRows';
import Icon, { type IconName } from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { LEGAL_CONTACT } from '@/lib/legal';
import { pageTitle } from '@/lib/metadata';
import { listMyTickets } from '@/server/services/support';
import { getOptionalUser } from '@/server/session';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'support.title');
}

const ACTIONS: { kind: 'problem' | 'suggestion' | 'question'; icon: IconName }[] = [
  { kind: 'problem', icon: 'flag' },
  { kind: 'suggestion', icon: 'star' },
  { kind: 'question', icon: 'message' },
];

export default async function SupportPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'support' });
  const { supabase, user } = await getOptionalUser();
  const mine = supabase && user ? await listMyTickets(supabase, 3) : null;
  return (
    <div className="sup">
      <PageHeader title={t('title')} sub={t('intro')} />
      <ul className="sup-actions">
        {ACTIONS.map((a) => (
          <li key={a.kind}>
            <Link href={`/support/new?type=${a.kind}`} data-testid={`support-${a.kind}`}>
              <span className="sup-ico" aria-hidden="true">
                <Icon name={a.icon} size={22} />
              </span>
              <span className="sup-row-text">
                <strong>{t(`actions.${a.kind}`)}</strong>
                <span className="mut">{t(`actions.${a.kind}Sub`)}</span>
              </span>
              <Icon name="right" size={18} />
            </Link>
          </li>
        ))}
      </ul>
      {user ? null : (
        <p className="mut">
          {t('signIn')} {t.rich('cantSignIn', { email: LEGAL_CONTACT, mail: (c) => <a href={`mailto:${LEGAL_CONTACT}`}>{c}</a> })}
        </p>
      )}
      {mine?.ok ? (
        <section aria-labelledby="sup-mine">
          <div className="sup-head">
            <h2 id="sup-mine">{t('my')}</h2>
            {mine.data.total > 0 ? <Link href="/support/tickets">{t('seeAll')}</Link> : null}
          </div>
          {mine.data.total > 0 ? <TicketRows tickets={mine.data.tickets} locale={locale} /> : <p className="mut">{t('noneText')}</p>}
        </section>
      ) : null}
      <section aria-labelledby="sup-more">
        <h2 id="sup-more">{t('more')}</h2>
        <p className="sup-links">
          <Link href="/help">
            <Icon name="help" size={18} /> {t('guides')}
          </Link>
          <Link href="/complaints">
            <Icon name="shield" size={18} /> {t('standards')}
          </Link>
        </p>
      </section>
    </div>
  );
}
