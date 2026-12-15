import PageHeader from '@/components/shared/PageHeader';
import HelpSearch from '@/components/help/HelpSearch';
import { Link } from '@/i18n/navigation';
import { CATEGORIES, guidesIn, searchIndex } from '@/content/help';
import { helpLang, helpUi } from '@/content/help/ui';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: helpUi((await params).locale).centre };
}

export default async function HelpHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const u = helpUi(locale);
  const lang = helpLang(locale);
  return (
    <div className="wide">
      <PageHeader title={u.home} sub={u.intro} />
      {lang !== 'en' ? <p className="mut">{u.draftNote}</p> : null}
      <HelpSearch entries={searchIndex(lang)} label={u.searchLabel} hint={u.searchHint} none={u.searchNone} results={u.results} />
      <h2>{u.topics}</h2>
      <ul className="help-cards" style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        {CATEGORIES.map((c) => (
          <li key={c.id} className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}><Link href={`/help/${c.id}`}>{c.title[lang]}</Link></h3>
            <p>{c.summary[lang]}</p>
            <p className="mut">{u.guideCount.replace('{n}', String(guidesIn(c.id).length))}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
