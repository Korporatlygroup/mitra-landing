import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

/** "Businesses | Products & services": the two ways to browse, shown on both pages. The approved top navigation is not touched. */
export default async function BrowseSwitch({ current }: { current: 'directory' | 'marketplace' }) {
  const t = await getTranslations('mkt.switch');
  return (
    <nav className="mk-switch" aria-label={t('label')}>
      <Link href="/directory" aria-current={current === 'directory' ? 'page' : undefined}>
        {t('businesses')}
      </Link>
      <Link href="/marketplace" aria-current={current === 'marketplace' ? 'page' : undefined}>
        {t('products')}
      </Link>
    </nav>
  );
}
