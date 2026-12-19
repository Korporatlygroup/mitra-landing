import { getFormatter, getTranslations } from 'next-intl/server';
import PageHeader from '@/components/shared/PageHeader';
import { Link } from '@/i18n/navigation';
import type { PublicOpportunity } from '@/lib/public-opportunity';

/**
 * What a signed-out visitor sees at the address of an opportunity: the approved public fields (title, provider, dates, a short
 * summary) and the way in. Nothing restricted is read, passed in, hidden or blurred: eligibility, source links and actions are not
 * in this page's data at all. `next` is this same page, so signing in or registering returns the person to the exact opportunity.
 */
export default async function PublicOpportunityPreview({ locale, item, next, verifiedAt }: { locale: string; item: PublicOpportunity; next: string; verifiedAt?: string | null }) {
  const t = await getTranslations({ locale, namespace: 'pubopp' });
  const fmt = await getFormatter({ locale });
  const day = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' });
  const q = `?next=${encodeURIComponent(next)}`;
  const isProgramme = !['event', 'tender', 'resource', 'announcement'].includes(item.type);
  const closesLabel = item.type === 'tender' ? fmt.dateTime(new Date(item.closesOn ?? 0), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }) : item.closesOn ? day(item.closesOn) : null;
  const rows: [string, string][] = [];
  if (item.provider) rows.push([t('field.provider'), item.provider]);
  if (item.startsOn) rows.push([t(item.type === 'event' ? 'field.starts' : item.type === 'announcement' ? 'field.published' : 'field.opens'), day(item.startsOn)]);
  if (item.closesOn && closesLabel) rows.push([t('field.closes'), closesLabel]);
  if (item.location) rows.push([t('field.place'), item.location]);

  return (
    <>
      <PageHeader title={item.title} sub={t(`type.${item.type}`)} />
      <article className="acard" aria-labelledby="pubopp-overview" data-testid="public-opportunity" style={{ maxWidth: 900 }}>
        {isProgramme ? <p className="muted" style={{ margin: 0 }}>{t(`status.${item.status ?? 'unconfirmed'}`)}</p> : null}
        {rows.length ? (
          <dl className="kv-grid" style={{ margin: 0 }}>
            {rows.map(([k, v]) => (
              <div key={k} className="kv">
                <dt className="kv-k">{k}</dt>
                <dd style={{ margin: 0 }}>{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <h2 id="pubopp-overview">{t('overview')}</h2>
        <p>{item.summary ?? t('noSummary')}</p>
        <p className="muted">{t('datesNote')}{verifiedAt ? ` ${t('field.checked', { date: day(verifiedAt) })}.` : ''}</p>
      </article>
      <section className="acard" aria-labelledby="pubopp-gate" data-testid="gov-gate" style={{ maxWidth: 900 }}>
        <h2 id="pubopp-gate">{t('gate.title')}</h2>
        <p style={{ margin: 0 }}>{t(isProgramme ? 'gate.bodyProgramme' : 'gate.bodyOpportunity')}</p>
        <div className="catalogue-action-row">
          <Link href={`/signup${q}`} locale={locale} className="btn btn-primary">{t('gate.register')}</Link>
          <Link href={`/login${q}`} locale={locale} className="btn btn-secondary">{t('gate.signIn')}</Link>
        </div>
        <p className="muted" style={{ margin: 0 }}>{t('gate.back')}</p>
      </section>
    </>
  );
}

/** Title, description and canonical for a preview page. The canonical is the English address, so the three language versions are one page for search. */
export function previewMetadata(item: PublicOpportunity, origin: string) {
  const description = item.summary ?? undefined;
  return {
    title: item.title,
    description,
    alternates: { canonical: `${origin}/en${item.path}` },
    openGraph: { title: item.title, description, url: `${origin}/en${item.path}`, type: 'website' as const },
    robots: { index: true, follow: true },
  };
}
