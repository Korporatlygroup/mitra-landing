import { Building2, CalendarClock, CalendarDays, Globe, Hash, Landmark, Layers, ListChecks, MapPin, ScrollText } from 'lucide-react';
import type { CSSProperties } from 'react';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import DetailHero, { GdtSection } from '@/components/gov/DetailHero';
import { OfficialLink } from '@/components/gov/DetailLayout';
import { KIND_ICONS } from '@/components/shared/opportunity/OpportunityCard';
import { mediaType } from '@/components/gov/ProgrammeMedia';
import OpportunityItem, { STATUS_TONE } from '@/components/gov/OpportunityItem';
import { opportunityFormat } from '@/components/gov/format';
import { InfoList, InfoRow } from '@/components/shared/InfoRow';
import StatusIndicator from '@/components/shared/StatusIndicator';
import { fromReviewed, sortOpportunities, type ReviewedRow } from '@/lib/gov-opportunities';
import { safeHttpsUrl, textLang } from '@/lib/gov-ui';
import { pageTitle } from '@/lib/metadata';
import type { ReviewedAction } from '@/server/services/opportunities';
import { getOptionalUser } from '@/server/session';
import OpportunityPreview, { previewMetadata } from '@/components/opportunities/OpportunityPreview';
import { siteOrigin } from '@/lib/insights';
import { getPublicOpportunityPreview } from '@/server/public-opportunities';

export async function generateMetadata({ params }: { params: Promise<{ locale: string; kind: string; id: string }> }) {
  const { locale, kind, id } = await params;
  // The approved public fields only (the same for every visitor, crawlers included).
  const preview = await getPublicOpportunityPreview(kind, id);
  return preview ? previewMetadata(preview, locale, siteOrigin()) : pageTitle(locale, 'gov.opps.title');
}

interface Item extends Omit<ReviewedRow, 'calendar_state'> {
  requirements: string | null;
  source_url: string | null;
}

const KINDS = ['event', 'tender', 'resource', 'announcement'] as const;
type Kind = (typeof KINDS)[number];

/**
 * A detail view of the same reviewed projection the list uses, never of the raw research payload. Each type has its own sections:
 * an event (dates, place, who should look), a tender (authority, reference, closing, requirements), a resource (purpose) and an
 * announcement (issuer, date, what was said).
 */
export default async function OpportunityDetail({ params }: { params: Promise<{ locale: string; kind: string; id: string }> }) {
  const { locale, kind: rawKind, id } = await params;
  if (!(KINDS as readonly string[]).includes(rawKind) || id.length > 160) notFound();
  const kind = rawKind as Kind;
  const { supabase, user } = await getOptionalUser();
  const t = await getTranslations({ locale, namespace: 'gov' });
  if (!supabase || !user) {
    // Signed out: the approved public fields and the way in (returning to this exact address), never the members' record.
    const preview = await getPublicOpportunityPreview(kind, id);
    if (!preview) notFound();
    return <OpportunityPreview locale={locale} item={preview} next={`/${locale}/business-help/opportunities/${kind}/${id}`} />;
  }
  const fmt = opportunityFormat(await getFormatter({ locale }), locale);
  const [{ data, error }, actionResult, listResult] = await Promise.all([
    supabase.rpc('get_reviewed_opportunity_detail', { p_kind: kind, p_id: id }),
    supabase.rpc('list_reviewed_opportunity_actions'),
    supabase.rpc('list_reviewed_opportunities', { p_kind: kind, p_query: null, p_within_days: null }),
  ]);
  if (error) throw new Error('Unable to load reviewed opportunity');
  const item = data as Item | null;
  if (!item) notFound();
  const rows = (listResult.data ?? []) as ReviewedRow[];
  const o = fromReviewed({ ...item, sectors: item.sectors ?? [], calendar_state: rows.find((r) => r.external_id === id)?.calendar_state ?? null });
  const actions = ((actionResult.data ?? []) as ReviewedAction[]).filter((a) => a.kind === kind && a.external_id === id);
  const related = sortOpportunities(rows.filter((r) => r.external_id !== id).map((r) => fromReviewed(r)), 'closing').slice(0, 3);
  const source = safeHttpsUrl(item.source_url);
  const primary = actions.find((a) => safeHttpsUrl(a.href));
  const place = [item.venue, item.area, item.country ? fmt.country(item.country) : null].filter(Boolean).join(', ');
  const dates = item.starts_on ? fmt.range(item.starts_on, item.ends_on) : null;
  const closes = item.closes_at ? fmt.dateTime(item.closes_at) : null;
  const providerLabel = t(kind === 'event' ? 'hub.d.organiser' : kind === 'tender' ? 'hub.d.authority' : kind === 'announcement' ? 'hub.d.issuer' : 'hub.d.provider');
  const aboutTitle = t(kind === 'event' ? 'hub.d.about' : kind === 'tender' ? 'hub.d.scope' : kind === 'resource' ? 'hub.d.purpose' : 'hub.d.announcement');

  const hrefPath = `/business-help/opportunities/${kind}/${encodeURIComponent(id)}`;
  const heroFacts = [
    ...(kind === 'event' && dates ? [{ icon: CalendarDays, label: t('hub.card.dates'), value: dates }] : []),
    ...(kind === 'event' ? [{ icon: MapPin, label: t('hub.d.venue'), value: item.venue || t('hub.card.venueTba') }] : []),
    ...(kind === 'tender' ? [{ icon: Hash, label: t('hub.card.reference'), value: item.external_id }] : []),
    ...(closes ? [{ icon: CalendarClock, label: t('hub.d.closes'), value: closes }] : []),
    ...(kind === 'announcement' && item.published_on ? [{ icon: CalendarDays, label: t('hub.d.published'), value: fmt.date(item.published_on) }] : []),
  ];
  const visit = primary ? primary.href : source;
  let n = 0;

  return (
    <>
      <DetailHero
        locale={locale}
        crumbs={[{ label: t('hub.crumbHome'), href: '/' }, { label: t('hub.crumb'), href: '/business-help' }, { label: t(`hub.cat.${kind}`), href: `/business-help?cat=${kind}` }, { label: item.title }]}
        crumbsLabel={t('hub.breadcrumb')}
        kindIcon={KIND_ICONS[kind]}
        kindLabel={t(`hub.kind.${kind}`)}
        status={o.status ? <StatusIndicator label={t(`pstatus.${o.status}`)} tone={STATUS_TONE[o.status]} hiddenPrefix={`${t('card.status')}: `} /> : null}
        title={item.title}
        provider={item.provider}
        providerIcon={Landmark}
        providerLabel={providerLabel}
        facts={heroFacts}
        photoType={mediaType(kind)}
        photoPath={hrefPath}
        photoText={[item.title, item.summary, item.provider].join(' ')}
      />
      <div className={`gdt-body${visit ? '' : ' gdt-body-solo'}`}>
        {visit ? (
          <aside className="gdt-panel gdt-in" aria-label={t('hub.d.summaryPanel')} style={{ '--i': 1 } as CSSProperties}>
            <div className="gdt-card">
              <div className="gdt-actions">
                <OfficialLink href={visit} variant="primary" cta>
                  {t('hub.d.visit')}
                </OfficialLink>
              </div>
            </div>
          </aside>
        ) : null}
        <div className="gdt-main">
        {item.summary ? (
          <GdtSection id="op-about-h" icon={ScrollText} i={n++} title={aboutTitle}>
            <p lang={textLang(item.summary)}>{item.summary}</p>
          </GdtSection>
        ) : null}

        {kind === 'tender' && item.requirements && item.requirements !== item.summary ? (
          <GdtSection id="op-req-h" icon={ListChecks} i={n++} title={t('hub.d.requirements')}>
            <p lang={textLang(item.requirements)}>{item.requirements}</p>
          </GdtSection>
        ) : null}

        {(kind === 'event' || kind === 'tender') && (dates || closes || place) ? (
          <GdtSection id="op-when-h" icon={CalendarDays} i={n++} title={t(kind === 'event' ? 'hub.d.when' : 'hub.d.dates')}>
            <InfoList className="gdt-facts-list">
              {dates ? (
                <InfoRow icon={CalendarDays} label={t('hub.card.dates')}>
                  {dates}
                </InfoRow>
              ) : null}
              {closes ? (
                <InfoRow icon={CalendarClock} label={t('hub.d.closes')}>
                  {closes}
                </InfoRow>
              ) : null}
              {place ? (
                <InfoRow icon={MapPin} label={t('hub.card.location')}>
                  {place}
                </InfoRow>
              ) : null}
            </InfoList>
          </GdtSection>
        ) : null}

        {item.sectors?.length || (kind !== 'event' && kind !== 'tender' && item.country) ? (
          <GdtSection id="op-who-h" icon={Layers} i={n++} title={t('hub.d.who')}>
            <InfoList className="gdt-facts-list">
              {item.sectors?.length ? (
                <InfoRow icon={Layers} label={t('hub.d.sectors')}>
                  {item.sectors.map((s) => s.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase())).join(', ')}
                </InfoRow>
              ) : null}
              {kind !== 'event' && kind !== 'tender' && item.country ? (
                <InfoRow icon={Globe} label={t('hub.f.country')}>
                  {fmt.country(item.country)}
                </InfoRow>
              ) : null}
            </InfoList>
          </GdtSection>
        ) : null}

        {kind === 'tender' ? (
          <p className="gdt-note" role="note">
            <Building2 size={18} aria-hidden="true" />
            <span>{t('hub.d.tenderNote')}</span>
          </p>
        ) : null}

        <GdtSection id="op-actions-h" icon={ListChecks} i={n++} title={t('hub.d.actions')}>
          {actions.length ? (
            <ul className="gdt-checks">
              {actions.map((a) => (
                <li key={a.action_id}>
                  <OfficialLink href={a.href}>
                    {a.label} · {new URL(a.href).hostname}
                  </OfficialLink>
                </li>
              ))}
            </ul>
          ) : (
            <p>{t('hub.d.noAction')}</p>
          )}
          {source ? (
            <p>
              <OfficialLink href={source}>
                {t('hub.d.sourceTitle')} · {new URL(source).hostname}
              </OfficialLink>
            </p>
          ) : null}
        </GdtSection>
              </div>
      </div>

      {related.length ? (
        <section aria-labelledby="op-rel-h" className="gdt-related">
          <h2 id="op-rel-h" className="opp-group">
            {t('hub.d.related')}
          </h2>
          <ul className="oppgrid">
            {related.map((r) => (
              <OpportunityItem key={r.key} o={r} locale={locale} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
