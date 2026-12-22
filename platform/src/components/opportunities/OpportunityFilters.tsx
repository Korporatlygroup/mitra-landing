import { getTranslations } from 'next-intl/server';
import Pagination from '@/components/shared/Pagination';
import { Link } from '@/i18n/navigation';
import type { PublicOpportunityType } from '@/lib/public-opportunity';
import './opportunities.css';
import { LucideIcon } from './parts';

export const hubHref = (p: { type?: string; q?: string; page?: number }) => {
  const sp = new URLSearchParams();
  if (p.type) sp.set('type', p.type);
  if (p.q) sp.set('q', p.q);
  if (p.page && p.page > 1) sp.set('page', String(p.page));
  const s = sp.toString();
  return `/opportunities${s ? `?${s}` : ''}`;
};

/** Search and category links. Only categories that have published records are offered, each with its real count. Works without JavaScript. */
export default async function OpportunityFilters({ locale, q, type, categories, total }: { locale: string; q: string; type: string; categories: { type: PublicOpportunityType; count: number }[]; total: number }) {
  const t = await getTranslations({ locale, namespace: 'pubopp' });
  return (
    <div className="xopp-filters">
      <form method="get" role="search" className="xopp-search">
        {type ? <input type="hidden" name="type" value={type} /> : null}
        <label className="sr" htmlFor="xopp-q">{t('hub.searchLabel')}</label>
        <span className="xopp-search-box">
          <LucideIcon name="search" size={18} />
          <input id="xopp-q" name="q" type="search" maxLength={80} defaultValue={q} placeholder={t('hub.searchPlaceholder')} />
        </span>
        <button type="submit" className="btn btn-primary">{t('hub.searchBtn')}</button>
        {q || type ? <Link href="/opportunities" locale={locale} className="btn btn-ghost">{t('hub.clear')}</Link> : null}
      </form>
      <nav aria-label={t('hub.categories')} className="xopp-cats">
        <Link href={hubHref({ q })} locale={locale} aria-current={type ? undefined : 'true'}>{t('hub.all')} <span>{total}</span></Link>
        {categories.map((c) => (
          <Link key={c.type} href={hubHref({ type: c.type, q })} locale={locale} aria-current={type === c.type ? 'true' : undefined}>
            {t(`type.${c.type}`)} <span>{c.count}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

/** Link pagination (the shared one): works without JavaScript, keeps search and category in the address. */
export async function Pager({ locale, page, pages, q, type }: { locale: string; page: number; pages: number; q: string; type: string }) {
  if (pages <= 1) return null;
  const t = await getTranslations({ locale, namespace: 'pubopp.hub' });
  return <Pagination page={page} pages={pages} hrefFor={(n) => hubHref({ type, q, page: n })} label={t('pager')} prev={t('prev')} next={t('next')} pageLabel={(n) => t('page', { n })} />;
}
