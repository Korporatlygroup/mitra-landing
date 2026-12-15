import Image from 'next/image';
import { notFound } from 'next/navigation';
import TourButton from '@/components/guide/TourButton';
import PageHeader from '@/components/shared/PageHeader';
import { Link } from '@/i18n/navigation';
import { CATEGORIES, guideBySlug } from '@/content/help';
import { helpLang, helpUi } from '@/content/help/ui';
import { resolveHelpRoute } from '@/content/help/route';
import { getOptionalUser, myMembershipsOnce } from '@/server/session';

export default async function HelpGuide({ params }: { params: Promise<{ locale: string; category: string; slug: string }> }) {
  const { locale, category, slug } = await params;
  const g = guideBySlug(slug);
  const c = CATEGORIES.find((x) => x.id === category);
  if (!g || !c || g.category !== c.id) notFound();
  const u = helpUi(locale);
  const lang = helpLang(locale);
  const t = g.text[lang];
  const { user, supabase } = await getOptionalUser();
  const ms = user && supabase ? await myMembershipsOnce(supabase, user.id) : [];
  const href = resolveHelpRoute(g.goTo, { business: ms.find((m) => m.org.type === 'business')?.org.id, partner: ms.find((m) => m.org.type === 'partner')?.org.id });
  const related = g.related.map(guideBySlug).filter((x) => x !== undefined);
  return (
    <div className="wide">
      <nav aria-label={u.breadcrumb} className="mut"><ol style={{ display: 'flex', gap: 8, listStyle: 'none', padding: 0, flexWrap: 'wrap' }}>
        <li><Link href="/help">{u.centre}</Link></li><li aria-hidden="true">/</li>
        <li><Link href={`/help/${c.id}`}>{c.title[lang]}</Link></li><li aria-hidden="true">/</li><li aria-current="page">{t.title}</li>
      </ol></nav>
      <PageHeader title={t.title} sub={t.summary} actions={<>
        {g.tour && user ? <TourButton label={u.startTour} /> : null}
        <Link className="btn btn-primary btn-sm" href={href}>{u.goTo}</Link>
      </>} />
      {lang !== 'en' ? <p className="mut">{u.draftNote}</p> : null}
      <section aria-labelledby="h-steps"><h2 id="h-steps">{u.steps}</h2><ol>{t.steps.map((s) => <li key={s}>{s}</li>)}</ol></section>
      {g.shot ? <figure><Image src={`/help/${g.shot.file}`} alt={g.shot.alt[lang]} width={1280} height={800} style={{ maxWidth: '100%', height: 'auto' }} /><figcaption className="mut">{u.shotNote}</figcaption></figure> : null}
      <section aria-labelledby="h-out"><h2 id="h-out">{u.outcome}</h2><p>{t.outcome}</p></section>
      <section aria-labelledby="h-faq"><h2 id="h-faq">{u.faq}</h2>
        {t.faq.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}
      </section>
      {related.length ? <section aria-labelledby="h-rel"><h2 id="h-rel">{u.related}</h2><ul>{related.map((r) => <li key={r.slug}><Link href={`/help/${r.category}/${r.slug}`}>{r.text[lang].title}</Link></li>)}</ul></section> : null}
    </div>
  );
}
