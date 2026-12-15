import { notFound } from 'next/navigation';
import PageHeader from '@/components/shared/PageHeader';
import { Link } from '@/i18n/navigation';
import { CATEGORIES, guidesIn } from '@/content/help';
import { helpLang, helpUi } from '@/content/help/ui';

export default async function HelpCategory({ params }: { params: Promise<{ locale: string; category: string }> }) {
  const { locale, category } = await params;
  const c = CATEGORIES.find((x) => x.id === category);
  if (!c) notFound();
  const u = helpUi(locale);
  const lang = helpLang(locale);
  return (
    <div className="wide">
      <nav aria-label={u.breadcrumb} className="mut"><ol style={{ display: 'flex', gap: 8, listStyle: 'none', padding: 0 }}>
        <li><Link href="/help">{u.centre}</Link></li><li aria-hidden="true">/</li><li aria-current="page">{c.title[lang]}</li>
      </ol></nav>
      <PageHeader title={c.title[lang]} sub={c.summary[lang]} />
      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 12 }}>
        {guidesIn(c.id).map((g) => (
          <li key={g.slug} className="card" style={{ padding: 16 }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}><Link href={`/help/${c.id}/${g.slug}`}>{g.text[lang].title}</Link></h2>
            <p style={{ marginBottom: 0 }}>{g.text[lang].summary}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
