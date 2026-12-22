import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getMainSiteUrl } from '@/lib/env';
import AccountMenu from './AccountMenu';
import HeaderMenu from './HeaderMenu';
import PublicNav from './PublicNav';
import Logo from './ui/Logo';
import { initialsOf } from './ui/Tag';

/**
 * Public top bar: logo, four nav pills, language switch, then Sign in / List your business, or My business and the account menu.
 * The logo takes a visitor to the public website (inok.my, English only); a member to their app home; staff to the console.
 */
export default async function SiteHeader({ locale, user }: { locale: string; user: { name: string; home: string } | null }) {
  const t = await getTranslations({ locale });
  const mainSite = getMainSiteUrl();
  return (
    <header className="pub-top">
      <div className="pub-wrap">
        <Logo locale={locale} href={user ? (user.home === '/admin' ? '/admin' : '/') : mainSite} label={`INOK: ${t('common.mainSite')}`} />
        <HeaderMenu
          label={t('common.menu')}
          quick={user ? null : <Link href="/login" className="btn btn-secondary btn-sm pub-quick">{t('nav.signIn')}</Link>}
        >
        <PublicNav mainSiteUrl={mainSite} />
        <div className="pub-actions">
          {user ? (
            <>
              <Link href={user.home} className="btn btn-dark btn-sm">
                {t('ws.myBusiness')}
              </Link>
              <AccountMenu initials={initialsOf(user.name)} name={user.name} mainSiteUrl={mainSite} />
            </>
          ) : (
            <>
              <Link href="/login" className="btn btn-secondary btn-sm">
                {t('nav.signIn')}
              </Link>
              <Link href="/list-your-business" className="btn btn-dark btn-sm">
                {t('ws.listYourBusiness')}
              </Link>
            </>
          )}
        </div>
        </HeaderMenu>
      </div>
    </header>
  );
}
