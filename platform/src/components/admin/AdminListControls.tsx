import { getTranslations } from 'next-intl/server';
import Pagination from '@/components/shared/Pagination';
import SearchFilterToolbar from '@/components/shared/SearchFilterToolbar';
import { adminHref } from '@/lib/admin-list';

/**
 * Search box and result count above an administration list, and the page links below it. Plain GET form: the address can be shared,
 * the back button works and nothing needs JavaScript. `keep` holds the other filters (for example the status tab) that the search must not drop.
 */
export async function AdminSearch({ locale, action, q, total, keep = {} }: { locale: string; action: string; q: string; total: number; keep?: Record<string, string> }) {
  const t = await getTranslations({ locale, namespace: 'adminUx.list' });
  return (
    <div className="adm-find">
      <SearchFilterToolbar action={`/${locale}${action}`} hidden={keep} search={{ name: 'q', id: 'adm-q', value: q, label: t('searchLabel'), placeholder: t('searchPlaceholder'), submit: t('search') }} />
      <p className="adm-count" role="status">
        {t('results', { n: total })}
        {q ? (
          <>
            {' · '}
            <a href={`/${locale}${adminHref(action, keep)}`}>{t('clear')}</a>
          </>
        ) : null}
      </p>
      {q && total === 0 ? (
        <p className="adm-nomatch" role="status">
          {t('noMatch', { q })}
        </p>
      ) : null}
    </div>
  );
}

export async function AdminPager({ locale, path, page, pages, params }: { locale: string; path: string; page: number; pages: number; params: Record<string, string> }) {
  const t = await getTranslations({ locale, namespace: 'adminUx.list' });
  return <Pagination page={page} pages={pages} hrefFor={(n) => adminHref(path, { ...params, page: n })} label={t('pager')} prev={t('prev')} next={t('next')} pageLabel={(n) => t('page', { n })} />;
}
