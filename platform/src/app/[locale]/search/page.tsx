import { getTranslations } from 'next-intl/server';
import PageHeader from '@/components/shared/PageHeader';
import Icon, { type IconName } from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { pageTitle } from '@/lib/metadata';
import { globalSearch, SEARCH_GROUPS, type SearchGroupKey } from '@/server/global-search';
import { requireSession } from '@/server/session';
import { getWorkspace } from '@/server/workspace';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'uiNav.search.title');
}

const ICON: Record<SearchGroupKey, IconName> = { businesses: 'store', own: 'box', products: 'globe', requests: 'board', suppliers: 'users', programmes: 'target', articles: 'news' };
/** Pages that take the same word and show every match. */
const ALL: Partial<Record<SearchGroupKey, string>> = { businesses: '/directory', products: '/catalogue', programmes: '/business-help', articles: '/news' };

/** Global search, grouped by kind. What may appear is decided by the database (see globalSearch). */
export default async function SearchPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const s = await requireSession({ locale, path: '/search', requireMfaIfNeeded: false });
  const t = await getTranslations({ locale, namespace: 'uiNav.search' });
  const q = (typeof sp.q === 'string' ? sp.q : '').trim().slice(0, 80);
  const ws = await getWorkspace();
  const found = await globalSearch(s.supabase, ws?.org ?? null, q);
  const groups = SEARCH_GROUPS.filter((g) => found[g].length > 0);

  return (
    <div className="wide gs">
      <PageHeader title={q ? t('results', { q }) : t('title')} sub={t('hint')} />
      <form role="search" method="get" className="gs-form" aria-label={t('title')}>
        <label className="sr" htmlFor="sq">
          {t('hint')}
        </label>
        <input id="sq" name="q" type="search" defaultValue={q} maxLength={80} />
        <button type="submit" className="btn btn-primary">
          <Icon name="search" size={18} />
          {t('title')}
        </button>
      </form>
      <p className="gs-note">{t('scope')}</p>
      {q.length === 1 ? <p role="status">{t('tooShort')}</p> : null}
      {q.length > 1 && groups.length === 0 ? (
        <div className="empty" role="status">
          <strong>{t('none', { q })}</strong>
        </div>
      ) : null}
      {groups.length > 1 ? (
        <nav aria-label={t('jump')}>
          <ul className="gs-jump">
            {groups.map((g) => (
              <li key={g}>
                <a href={`#found-${g}`}>
                  {t(`g.${g}`)} <b>{found[g].length}</b>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {groups.length ? (
        <div className="gs-grid">
          {groups.map((g) => (
            <section key={g} id={`found-${g}`} className="gs-group" aria-labelledby={`sg-h-${g}`} data-group={g}>
              <h2 id={`sg-h-${g}`}>
                <Icon name={ICON[g]} size={20} />
                {t(`g.${g}`)}
              </h2>
              <ul>
                {found[g].map((h, n) => (
                  <li key={`${h.href}-${n}`}>
                    <Link href={h.href} className="gs-hit">
                      <strong>{h.title}</strong>
                      {h.kind ? <span>{t(`kind.${h.kind}`)}</span> : null}
                      {h.sub ? <span>{h.sub.length > 140 ? `${h.sub.slice(0, 137)}…` : h.sub}</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
              {ALL[g] ? (
                <Link className="gs-all" href={`${ALL[g]}?q=${encodeURIComponent(q)}`}>
                  {t(`more.${g}`)}
                  <Icon name="forward" size={16} />
                </Link>
              ) : null}
            </section>
          ))}
        </div>
      ) : null}
    </div>
  );
}
