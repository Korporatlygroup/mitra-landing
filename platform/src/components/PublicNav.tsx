'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';

/** Centred top-bar pills. The active one is ink with white text (aria-current="page"). */
export default function PublicNav({ mainSiteUrl }: { mainSiteUrl: string }) {
  const t = useTranslations();
  const path = usePathname();
  const items = [
    { href: '/opportunities', label: t('nav.opportunities') },
    { href: '/news', label: t('nav.insights') },
    { href: '/directory', label: t('nav.explore') },
    { href: '/membership', label: t('membership.nav') },
  ];
  return (
    <nav aria-label={t('common.mainNav')} className="pub-nav">
      <a href={mainSiteUrl} className="nl">
        {t('nav.home')}
      </a>
      {items.map((i) => (
        <Link key={i.href} href={i.href} className="nl" aria-current={path === i.href || path.startsWith(`${i.href}/`) ? 'page' : undefined}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
