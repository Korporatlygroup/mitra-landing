import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { getLegalContent } from '@/content/legal';
import { Link } from '@/i18n/navigation';
import { fillDocument, LEGAL_DOCS, LEGAL_UPDATED, type Block, type LegalSlug } from '@/lib/legal';
import LegalToc from './LegalToc';

const NAV_KEY: Record<LegalSlug, string> = {
  privacy: 'navPrivacy',
  terms: 'navTerms',
  'marketplace-policy': 'navMarketplace',
  cookies: 'navCookies',
  'government-disclaimer': 'navGovernment',
  complaints: 'navComplaints',
};

function renderBlock(b: Block, i: number): ReactNode {
  if ('p' in b) return <p key={i}>{b.p}</p>;
  if ('ul' in b)
    return (
      <ul key={i}>
        {b.ul.map((x, j) => (
          <li key={j}>{x}</li>
        ))}
      </ul>
    );
  // Wide tables read as stacked cards at every size; narrow ones become cards on phones (see .legal-table in ui.css).
  // Roles are explicit because changing `display` would otherwise drop the table semantics.
  const { head, rows } = b.table;
  return (
    <table key={i} role="table" className={head.length > 3 ? 'legal-table legal-cards' : 'legal-table'}>
      <thead role="rowgroup">
        <tr role="row">
          {head.map((h) => (
            <th key={h} scope="col" role="columnheader">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((r, j) => (
          <tr key={j} role="row">
            {r.map((c, k) =>
              k === 0 ? (
                <th key={k} scope="row" role="rowheader">
                  {c}
                </th>
              ) : (
                <td key={k} role="cell" data-label={head[k]}>
                  {c}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const DATE_LOCALE: Record<string, string> = { en: 'en-GB', ms: 'ms-MY', ta: 'ta-MY' };

/** One legal document: title, revision date, table of contents and numbered sections. Works for signed-out visitors. */
export default async function LegalPage({ locale, slug }: { locale: string; slug: LegalSlug }) {
  const t = await getTranslations({ locale, namespace: 'legalUi' });
  const doc = fillDocument(getLegalContent(locale, slug));
  const updated = new Intl.DateTimeFormat(DATE_LOCALE[locale] ?? 'en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(LEGAL_UPDATED));
  const related = (
    <ul>
      {LEGAL_DOCS.filter((d) => d !== slug).map((d) => (
        <li key={d}>
          <Link href={`/${d}`} locale={locale}>
            {t(NAV_KEY[d])}
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="legal wide" id="legal-top">
      <header className="legal-head">
        <h1>{doc.title}</h1>
        <p className="legal-dates">
          {t('updated')}: <time dateTime={LEGAL_UPDATED}>{updated}</time>
        </p>
      </header>
      <div className="legal-grid">
        <aside className="legal-aside">
          <LegalToc items={doc.sections.map(({ id, title }) => ({ id, title }))} label={t('contents')} />
        </aside>
        <article className="legal-body">
          <p className="legal-intro">{doc.intro}</p>
          {doc.sections.map((s, i) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`}>
                <span className="legal-num">{i + 1}.</span>
                <span>{s.title}</span>
              </h2>
              {s.blocks.map(renderBlock)}
            </section>
          ))}
          <nav className="legal-others" aria-label={t('otherPolicies')}>
            <p className="legal-side-title">{t('otherPolicies')}</p>
            {related}
          </nav>
          <p className="legal-top">
            <a href="#legal-top">{t('backToTop')}</a>
          </p>
        </article>
      </div>
    </div>
  );
}
